const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*" } // Her yerden bağlantıya izin ver
});

// Railway'in atadığı portu kullan, yoksa 3000
const PORT = process.env.PORT || 3000;

// Ülkeler ve Zorluk Seviyeleri (1: Kolay, 3: Zor)
const COUNTRIES = [
    { code: 'TR', name: 'Turkey', flagUrl: 'https://flagcdn.com/w320/tr.png', difficulty: 1 },
    { code: 'US', name: 'USA', flagUrl: 'https://flagcdn.com/w320/us.png', difficulty: 1 },
    { code: 'DE', name: 'Germany', flagUrl: 'https://flagcdn.com/w320/de.png', difficulty: 1 },
    { code: 'FR', name: 'France', flagUrl: 'https://flagcdn.com/w320/fr.png', difficulty: 1 },
    { code: 'BR', name: 'Brazil', flagUrl: 'https://flagcdn.com/w320/br.png', difficulty: 2 },
    { code: 'JP', name: 'Japan', flagUrl: 'https://flagcdn.com/w320/jp.png', difficulty: 2 },
    { code: 'AZ', name: 'Azerbaijan', flagUrl: 'https://flagcdn.com/w320/az.png', difficulty: 2 },
    { code: 'NG', name: 'Nigeria', flagUrl: 'https://flagcdn.com/w320/ng.png', difficulty: 3 },
    { code: 'KG', name: 'Kyrgyzstan', flagUrl: 'https://flagcdn.com/w320/kg.png', difficulty: 3 },
];

let waitingPlayer = null; 
const games = {}; 

io.on('connection', (socket) => {
    console.log('Yeni oyuncu bağlandı:', socket.id);

    // Oyuna Katılma
    socket.on('join_game', () => {
        if (waitingPlayer && waitingPlayer.id !== socket.id) {
            // Eşleşme oldu
            const gameId = uuidv4();
            const player1 = waitingPlayer;
            const player2 = socket;

            waitingPlayer = null;

            games[gameId] = {
                id: gameId,
                players: [
                    { id: player1.id, score: 0 },
                    { id: player2.id, score: 0 }
                ],
                currentRound: 0,
                activeQuestion: null,
                timer: null
            };

            player1.join(gameId);
            player2.join(gameId);

            io.to(gameId).emit('game_start', { gameId });
            console.log(`Oyun başladı: ${gameId}`);

            // 3 saniye sonra ilk soru
            setTimeout(() => nextRound(gameId), 3000);

        } else {
            waitingPlayer = socket;
            socket.emit('waiting_opponent');
        }
    });

    // Cevap Verme
    socket.on('submit_answer', ({ gameId, countryCode }) => {
        const game = games[gameId];
        if (!game || !game.activeQuestion) return;

        const isCorrect = countryCode === game.activeQuestion.code;
        const playerIndex = game.players.findIndex(p => p.id === socket.id);
        
        if (playerIndex !== -1) {
            // Doğruysa +10, Yanlışsa -5 puan
            if (isCorrect) {
                game.players[playerIndex].score += 10;
                
                // Biri doğru bildiğinde tur biter
                io.to(gameId).emit('round_result', {
                    winner: socket.id,
                    correctCountry: game.activeQuestion.code,
                    scores: game.players
                });
                
                clearTimeout(game.timer);
                setTimeout(() => nextRound(gameId), 2000);
            } else {
                game.players[playerIndex].score = Math.max(0, game.players[playerIndex].score - 5);
                // Yanlış cevapta oyun devam eder, sadece puan düşer ve client güncellenir
                io.to(gameId).emit('score_update', { scores: game.players });
            }
        }
    });

    socket.on('disconnect', () => {
        if (waitingPlayer === socket) waitingPlayer = null;
        // Bağlantı koparsa oyun bitirme mantığı eklenebilir
    });
});

function nextRound(gameId) {
    const game = games[gameId];
    if (!game) return;

    game.currentRound++;
    
    // 10 Tur Sonunda Bitiş
    if (game.currentRound > 10) {
        io.to(gameId).emit('game_over', { scores: game.players });
        delete games[gameId];
        return;
    }

    // Zorluk Ayarlama
    let diff = 1;
    if (game.currentRound > 6) diff = 3;
    else if (game.currentRound > 3) diff = 2;

    const questions = COUNTRIES.filter(c => c.difficulty === diff);
    // Eğer o zorlukta soru kalmazsa hepsinden seç
    const pool = questions.length > 0 ? questions : COUNTRIES;
    const question = pool[Math.floor(Math.random() * pool.length)];
    
    game.activeQuestion = question;

    io.to(gameId).emit('new_question', {
        round: game.currentRound,
        flagUrl: question.flagUrl,
        duration: 10
    });

    if (game.timer) clearTimeout(game.timer);
    
    // Süre dolunca
    game.timer = setTimeout(() => {
        io.to(gameId).emit('time_up', {
            correctCountry: question.code,
            scores: game.players
        });
        setTimeout(() => nextRound(gameId), 2000);
    }, 10000);
}

server.listen(PORT, () => {
    console.log(`Server ${PORT} portunda çalışıyor`);
});