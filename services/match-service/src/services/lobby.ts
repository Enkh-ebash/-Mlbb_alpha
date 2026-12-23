import { Prisma } from "@prisma/client";
import { HeroLite } from "./hero-client";

export const READY_SECONDS = Number(process.env.READY_CHECK_SECONDS ?? 30);
export const TURN_SECONDS = Number(process.env.VETO_TURN_SECONDS ?? 20);
export const BANS_PER_PLAYER = Number(process.env.BANS_PER_PLAYER ?? 2);

export type Tx = Prisma.TransactionClient;

export const addSeconds = (s: number) => new Date(Date.now() + s * 1000);

/** The veto needs enough heroes to be meaningful; otherwise the lobby skips straight to LIVE. */
export function vetoPossible(heroes: HeroLite[]): boolean {
  return heroes.length >= BANS_PER_PLAYER * 2 + 4;
}

/** Whose turn it is for the n-th ban (0-based): A, B, A, B … */
export function turnUser(match: { playerAId: string; playerBId: string }, banCount: number): string {
  return banCount % 2 === 0 ? match.playerAId : match.playerBId;
}

/** After a ban was written: either hand the turn to the other player or finish the veto. */
export async function advanceAfterBan(
  tx: Tx,
  match: { id: string; playerAId: string; playerBId: string },
  banCount: number
) {
  if (banCount >= BANS_PER_PLAYER * 2) {
    await tx.match.update({ where: { id: match.id }, data: { phase: "LIVE", turnUserId: null, turnDeadline: null } });
  } else {
    await tx.match.update({
      where: { id: match.id },
      data: { turnUserId: turnUser(match, banCount), turnDeadline: addSeconds(TURN_SECONDS) },
    });
  }
}
