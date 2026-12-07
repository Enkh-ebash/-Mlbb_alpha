import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  api, pairPlayers, getElo, findKey, registerUser, dockerAvailable, promoteToModerator,
  waitFor, waitForEloChange, internalHeaders,
} from './helpers';

describe('matchmaking → match → голосолт → Elo (end-to-end)', () => {
  it('хоёр тоглогч хосолж, матч үүснэ', async () => {
    const { a, b, matchId } = await pairPlayers();
    const r = await api('match', 'GET', `/matches/${matchId}`, { token: a.token });
    expect(r.status).toBe(200);
    const ids = [findKey(r.body, 'playerAId'), findKey(r.body, 'playerBId')];
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    // нөгөө тоглогч мөн адил матчаа харна
    const sb = await api('matchmaking', 'GET', '/matchmaking/status', { token: b.token });
    expect(String(findKey(sb.body, 'matchId'))).toBe(matchId);
  });

  it('оролцогч өрөөний код оруулна', async () => {
    const { a, matchId } = await pairPlayers();
    const r = await api('match', 'PATCH', `/matches/${matchId}/room-code`, { token: a.token, body: { roomCode: 'ABC123' } });
    expect(r.status).toBeLessThan(300);
    const m = await api('match', 'GET', `/matches/${matchId}`, { token: a.token });
    expect(findKey(m.body, 'roomCode')).toBe('ABC123');
  });

  it('гуравдагч этгээд санал өгөх боломжгүй (403)', async () => {
    const { a, matchId } = await pairPlayers();
    const stranger = await registerUser('qa_x');
    const r = await api('match', 'POST', `/matches/${matchId}/result`, { token: stranger.token, body: { winnerId: a.id } });
    expect(r.status).toBe(403);
  });

  it('ижил санал → автоматаар батлагдаж, Elo ялагчид нэмэгдэж, ялагдагчид буурна', async () => {
    const { a, b, matchId } = await pairPlayers();
    const [eloA0, eloB0] = [await getElo(a), await getElo(b)];

    const v1 = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id } });
    expect(v1.status).toBeLessThan(300);
    const v2 = await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: a.id } });
    expect(v2.status).toBeLessThan(300);

    // Elo шинэчлэлт асинхрон — ХОЁР тоглогчийнх хоёулаа өөрчлөгдөхийг хүлээнэ
    const { ea: eloA1, eb: eloB1 } = await waitForEloChange(a, b, eloA0, eloB0);
    expect(eloA1).toBeGreaterThan(eloA0);
    expect(eloB1).toBeLessThan(eloB0);
  });

  it('хаагдсан матчид дахин санал өгөх 409', async () => {
    const { a, b, matchId } = await pairPlayers();
    await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id } });
    await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: a.id } });
    const late = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: b.id } });
    expect(late.status).toBe(409);
  });

  it('өрсөлдөгч 2 өөр ялагч сонговол DISPUTED болж, Elo өөрчлөгдөхгүй', async () => {
    const { a, b, matchId } = await pairPlayers();
    const [eloA0, eloB0] = [await getElo(a), await getElo(b)];

    const v1 = await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id } });
    expect(v1.body.status).toBe('WAITING_FOR_OPPONENT');
    const v2 = await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: b.id } });
    expect(v2.body.status).toBe('DISPUTED');

    await new Promise((r) => setTimeout(r, 3_000));
    expect(await getElo(a)).toBe(eloA0);
    expect(await getElo(b)).toBe(eloB0);
  });

  describe.skipIf(!dockerAvailable())('admin шалгалт (docker шаардана: DB дээр role-ыг ADMIN болгоно)', () => {
    it('санал зөрвөл admin жагсаалтад гарч, admin ялагчийг сонгоход Elo НЭГ удаа шинэчлэгдэнэ', async () => {
      const { a, b, matchId } = await pairPlayers();
      const [eloA0, eloB0] = [await getElo(a), await getElo(b)];
      await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id, kills: 5, deaths: 2, assists: 3 } });
      await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: b.id, kills: 4, deaths: 5, assists: 1 } });

      const admin = await registerUser('qa_adm');
      promoteToModerator(admin.username);

      const pending = await api('match', 'GET', '/matches/results/pending', { token: admin.token });
      expect(pending.status).toBe(200);
      const item = (pending.body as any[]).find((r) => r.matchId === matchId);
      expect(item).toBeTruthy();
      expect(item.reason).toBe('PLAYERS_DISAGREE');
      expect(item.votes).toHaveLength(2);

      // санал зөрсөн үед ялагчийг заавал сонгох ёстой
      const noWinner = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: admin.token, body: { decision: 'APPROVED' } });
      expect(noWinner.status).toBe(400);
      // ялагч нь тоглогчдын нэг байх ёстой
      const badWinner = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: admin.token, body: { decision: 'APPROVED', winnerId: randomUUID() } });
      expect(badWinner.status).toBe(400);

      const ok = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: admin.token, body: { decision: 'APPROVED', winnerId: a.id, notes: 'qa' } });
      expect(ok.status).toBe(200);

      const { ea, eb } = await waitForEloChange(a, b, eloA0, eloB0);
      expect(ea).toBeGreaterThan(eloA0);
      expect(eb).toBeLessThan(eloB0);

      // дахин шалгах боломжгүй (Elo давхар орохгүй)
      const again = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: admin.token, body: { decision: 'APPROVED', winnerId: a.id } });
      expect(again.status).toBe(409);
      await new Promise((r) => setTimeout(r, 2_000));
      expect(await getElo(a)).toBe(ea);
      expect(await getElo(b)).toBe(eb);

      // жагсаалтаас алга болсон
      const after = await api('match', 'GET', '/matches/results/pending', { token: admin.token });
      expect((after.body as any[]).some((r) => r.matchId === matchId)).toBe(false);
    });

    it('admin татгалзвал матч цуцлагдаж, Elo өөрчлөгдөхгүй', async () => {
      const { a, b, matchId } = await pairPlayers();
      const [eloA0, eloB0] = [await getElo(a), await getElo(b)];
      await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id } });
      await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: b.id } });

      const admin = await registerUser('qa_adm2');
      promoteToModerator(admin.username);
      const pending = await api('match', 'GET', '/matches/results/pending', { token: admin.token });
      const item = (pending.body as any[]).find((r) => r.matchId === matchId);

      const rej = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: admin.token, body: { decision: 'REJECTED' } });
      expect(rej.status).toBe(200);

      const m = await api('match', 'GET', `/matches/${matchId}`, { token: a.token });
      expect(findKey(m.body, 'status')).toBe('CANCELLED');
      await new Promise((r) => setTimeout(r, 2_000));
      expect(await getElo(a)).toBe(eloA0);
      expect(await getElo(b)).toBe(eloB0);
    });

    it('тоглогч өөрийн тоглолтыг шалгаж чадахгүй', async () => {
      const { a, b, matchId } = await pairPlayers();
      await api('match', 'POST', `/matches/${matchId}/result`, { token: a.token, body: { winnerId: a.id } });
      await api('match', 'POST', `/matches/${matchId}/result`, { token: b.token, body: { winnerId: b.id } });
      promoteToModerator(a.username); // a нь admin болсон ч өөрийн тоглолтыг шалгах эрхгүй
      const pending = await api('match', 'GET', '/matches/results/pending', { token: a.token });
      const item = (pending.body as any[]).find((r) => r.matchId === matchId);
      const r = await api('match', 'POST', `/matches/results/${item.id}/review`, { token: a.token, body: { decision: 'APPROVED', winnerId: a.id } });
      expect(r.status).toBe(403);
    });
  });

  it('Elo apply-result нь matchId тус бүрт НЭГ удаа л хэрэгжинэ (идемпотент)', async () => {
    const p1 = await registerUser('qa_i1');
    const p2 = await registerUser('qa_i2');
    const body = { matchId: randomUUID(), matchType: 'SOLO_1V1', winnerId: p1.id, playerAId: p1.id, playerBId: p2.id, stats: [] };

    const first = await api('elo', 'POST', '/internal/apply-result', { headers: internalHeaders, body });
    expect(first.status).toBe(200);
    const [e1, e2] = [await getElo(p1), await getElo(p2)];
    expect(e1).toBeGreaterThan(1000);
    expect(e2).toBeLessThan(1000);

    const second = await api('elo', 'POST', '/internal/apply-result', { headers: internalHeaders, body });
    expect(second.status).toBe(200);
    expect(second.body.alreadyApplied).toBe(true);
    expect(await getElo(p1)).toBe(e1);
    expect(await getElo(p2)).toBe(e2);
  });

  it('Elo apply-result: ялагч нь тоглогчдын нэг биш бол 400', async () => {
    const p1 = await registerUser('qa_w1');
    const p2 = await registerUser('qa_w2');
    const r = await api('elo', 'POST', '/internal/apply-result', {
      headers: internalHeaders,
      body: { matchId: randomUUID(), winnerId: randomUUID(), playerAId: p1.id, playerBId: p2.id },
    });
    expect(r.status).toBe(400);
  });

  it('хожигдсон ч сайн тоглосон тоглогч, муу тоглосноос БАГА Elo алдана', async () => {
    const mk = async (kills: number, deaths: number, assists: number) => {
      const w = await registerUser('qa_pw');
      const l = await registerUser('qa_pl');
      await api('elo', 'POST', '/internal/apply-result', {
        headers: internalHeaders,
        body: {
          matchId: randomUUID(), matchType: 'SOLO_1V1', winnerId: w.id, playerAId: w.id, playerBId: l.id,
          stats: [{ userId: l.id, kills, deaths, assists, isMvp: false }],
        },
      });
      return 1000 - (await getElo(l));
    };
    const lossWhenGood = await mk(15, 1, 10);
    const lossWhenBad = await mk(0, 10, 0);
    expect(lossWhenGood).toBeLessThan(lossWhenBad);
  });
});
