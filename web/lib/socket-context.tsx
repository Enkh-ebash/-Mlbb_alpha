"use client";

import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import type { Socket } from "socket.io-client";
import { useAuth } from "./auth-context";
import { connectChatSocket } from "./socket";

const SocketContext = createContext<Socket | null>(null);

/** One shared realtime connection per logged-in session (presence, duel invites, friend actions). */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      return;
    }
    const s = connectChatSocket(token);
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
