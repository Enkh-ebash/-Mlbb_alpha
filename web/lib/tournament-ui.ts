import type { TournamentStatus } from "./api";

export const STATUS_LABEL: Record<TournamentStatus, string> = {
  REGISTRATION: "Бүртгэл нээлттэй",
  ONGOING: "Явагдаж байна",
  COMPLETED: "Дууссан",
  CANCELLED: "Цуцлагдсан",
};

export const STATUS_COLOR: Record<TournamentStatus, string> = {
  REGISTRATION: "text-teal border-teal/40",
  ONGOING: "text-gold border-gold/40",
  COMPLETED: "text-text-secondary border-white/15",
  CANCELLED: "text-coral border-coral/40",
};
