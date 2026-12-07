import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { api, pairPlayers, registerUser, getElo, internalHeaders } from './helpers';

/**
 * Өмнө нь энд `it.fails` ашигласан байсан (дефект байхад тест "ногоон" гардаг байсан).
 * Дефектүүд засагдсан тул бүгд энгийн `it` болсон — одоо буцаж эвдэрвэл тест УЛАЪНА.
 */
describe('Аюулгүй байдал', () => {
  it('/internal/* түлхүүргүй бол 403 (auth-service) — Elo өөрчлөгдөхгүй', async () => {
    const victim = await registerUser('qa_victim');
    const r = await api('auth', 'PATCH', `/internal/users/${victim.id}/elo`, { body: { eloRating: 9999 } });
    expect(r.status).toBe(403);
    expect(await getElo(victim)).toBe(1000);
  });

  it('/internal/apply-result түлхүүргүй бол 403 (elo-service)', async () => {
    const r = await api('elo', 'POST', '/internal/apply-result', {
      body: { matchId: randomUUID(), winnerId: 'x', playerAId: 'x', playerBId: 'y' },
    });
    expect(r.status).toBe(403);
  });

  it('/internal/matches түлхүүргүй бол 403 (match-service)', async () => {
    const r = await api('match', 'POST', '/internal/matches', { body: { playerAId: 'a', playerBId: 'b' } });
    expect(r.status).toBe(403);
  });

  it('буруу түлхүүр 403', async () => {
    const r = await api('auth', 'GET', '/internal/stats/users-count', { headers: { 'x-internal-key': 'wrong' } });
    expect(r.status).toBe(403);
  });

  it('/internal-ийн түлхүүртэй хандалт ажиллана', async () => {
    const r = await api('auth', 'GET', '/internal/stats/users-count', { headers: internalHeaders });
    expect(r.status).toBe(200);
  });

  it('нийтийн users-count нээлттэй (нүүр хуудас үүнийг ашигладаг)', async () => {
    const r = await api('auth', 'GET', '/auth/stats/users-count');
    expect(r.status).toBe(200);
    expect(typeof r.body.count).toBe('number');
  });

  it('оролцогч биш хүн өрөөний кодыг өөрчилж болохгүй (403)', async () => {
    const { matchId } = await pairPlayers();
    const stranger = await registerUser('qa_intruder');
    const r = await api('match', 'PATCH', `/matches/${matchId}/room-code`, { token: stranger.token, body: { roomCode: 'HACKED' } });
    expect(r.status).toBe(403);
  });

  it('оролцогч биш хүн чужой матчийн мэдээллийг харж болохгүй (403)', async () => {
    const { matchId } = await pairPlayers();
    const stranger = await registerUser('qa_peek');
    const r = await api('match', 'GET', `/matches/${matchId}`, { token: stranger.token });
    expect(r.status).toBe(403);
  });

  it('жирийн тоглогч POST /matches-ээр хуурамч матч үүсгэж болохгүй (403)', async () => {
    const a = await registerUser('qa_fk1');
    const b = await registerUser('qa_fk2');
    const r = await api('match', 'POST', '/matches', { token: a.token, body: { playerAId: a.id, playerBId: b.id } });
    expect(r.status).toBe(403);
  });

  it('жирийн тоглогч moderator жагсаалтыг харж болохгүй (403)', async () => {
    const u = await registerUser('qa_plain');
    expect((await api('match', 'GET', '/matches/results/pending', { token: u.token })).status).toBe(403);
    expect((await api('match', 'POST', `/matches/results/${randomUUID()}/review`, { token: u.token, body: { decision: 'APPROVED' } })).status).toBe(403);
  });

  it('ялагч нь тоглогчдын нэг биш бол 400 (хоёулаа Elo алдах боломжгүй)', async () => {
    const { a, b, matchId } = await pairPlayers();
    const bogus = randomUUID();
    const r = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: bogus } });
    expect(r.status).toBe(400);
    const r2 = await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: bogus } });
    expect(r2.status).toBe(400);
  });

  it('буруу KDA утга 400', async () => {
    const { a, matchId } = await pairPlayers();
    const r = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id, kills: -5 } });
    expect(r.status).toBe(400);
    const r2 = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id, kills: 'lots' } });
    expect(r2.status).toBe(400);
  });

  it('heroes/sync түлхүүргүй бол 403', async () => {
    const r = await api('hero', 'POST', '/heroes/sync');
    expect(r.status).toBe(403);
  });

  it('и-мэйлийн том/жижиг үсгээр давхар бүртгүүлж болохгүй', async () => {
    const u = await registerUser('qa_case');
    const r = await api('auth', 'POST', '/auth/register', {
      body: { username: `${u.username}x`.slice(0, 24), email: u.email.toUpperCase(), password: 'Passw0rd123' },
    });
    expect(r.status).toBe(409);
  });
});
