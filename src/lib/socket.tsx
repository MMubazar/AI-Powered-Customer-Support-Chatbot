'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { ensureAccessToken, onAuthChange } from './api';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export type SocketStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'error';

interface SocketValue {
  socket: Socket | null;
  status: SocketStatus;
  /** Subscribe to a server event for the lifetime of the caller. */
  on<T = unknown>(event: string, handler: (payload: T) => void): () => void;
  emit(event: string, payload?: unknown): void;
  /** Emit and await the server's acknowledgement. */
  request<T = Record<string, unknown>>(event: string, payload?: unknown): Promise<T>;
  joinConversation(conversationId: string): void;
  leaveConversation(conversationId: string): void;
  setTyping(conversationId: string, typing: boolean): void;
}

const SocketContext = createContext<SocketValue | null>(null);

/**
 * One socket per session, shared by every screen.
 *
 * Reconnection is left to Socket.io, but the token is re-read on each attempt:
 * a reconnect after an access token has expired must present the new one, or the
 * handshake fails and the client sits there disconnected.
 */
export function SocketProvider({ enabled = true, children }: { enabled?: boolean; children: ReactNode }) {
  const socketRef = useRef<Socket | null>(null);
  const [status, setStatus] = useState<SocketStatus>('idle');
  /** Rooms we are in, so they can be rejoined after a reconnect. */
  const roomsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let socket: Socket | null = null;

    (async () => {
      const token = await ensureAccessToken();
      if (!token || disposed) return;

      setStatus('connecting');
      socket = io(SOCKET_URL, {
        path: '/socket.io',
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 600,
        reconnectionDelayMax: 8000,
        timeout: 12_000,
        withCredentials: true,
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setStatus('live');
        // Re-enter every conversation room; the server has no memory of them.
        for (const id of roomsRef.current) socket?.emit('conversation:join', { conversationId: id });
      });

      socket.on('disconnect', (reason) => {
        setStatus(reason === 'io client disconnect' ? 'idle' : 'reconnecting');
      });

      socket.io.on('reconnect_attempt', async () => {
        const fresh = await ensureAccessToken();
        if (fresh && socket) socket.auth = { token: fresh };
      });

      socket.on('connect_error', (err) => {
        // An auth failure will not fix itself by retrying with the same token.
        setStatus(err.message === 'unauthorized' ? 'error' : 'reconnecting');
      });
    })();

    // Signing out must drop the socket, or it keeps streaming to a dead session.
    const unsubscribe = onAuthChange((signedIn) => {
      if (!signedIn && socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        roomsRef.current.clear();
        setStatus('idle');
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
      socket?.removeAllListeners();
      socket?.disconnect();
      socketRef.current = null;
      setStatus('idle');
    };
  }, [enabled]);

  const on = useCallback(<T,>(event: string, handler: (payload: T) => void) => {
    const socket = socketRef.current;
    if (!socket) return () => undefined;
    socket.on(event, handler as (...args: unknown[]) => void);
    return () => {
      socket.off(event, handler as (...args: unknown[]) => void);
    };
  }, []);

  const emit = useCallback((event: string, payload?: unknown) => {
    socketRef.current?.emit(event, payload);
  }, []);

  const request = useCallback(<T,>(event: string, payload?: unknown) => {
    return new Promise<T>((resolve, reject) => {
      const socket = socketRef.current;
      if (!socket?.connected) return reject(new Error('Not connected'));
      // A dropped ack would otherwise leave the caller waiting forever.
      const timer = setTimeout(() => reject(new Error('The server did not respond')), 12_000);
      socket.emit(event, payload, (response: T & { ok?: boolean; error?: string }) => {
        clearTimeout(timer);
        if (response?.ok === false) reject(new Error(response.error ?? 'That did not work'));
        else resolve(response);
      });
    });
  }, []);

  const joinConversation = useCallback((conversationId: string) => {
    roomsRef.current.add(conversationId);
    socketRef.current?.emit('conversation:join', { conversationId });
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    roomsRef.current.delete(conversationId);
    socketRef.current?.emit('conversation:leave', { conversationId });
  }, []);

  const setTyping = useCallback((conversationId: string, typing: boolean) => {
    socketRef.current?.emit('typing', { conversationId, typing });
  }, []);

  const value = useMemo<SocketValue>(
    () => ({
      socket: socketRef.current,
      status,
      on,
      emit,
      request,
      joinConversation,
      leaveConversation,
      setTyping,
    }),
    [status, on, emit, request, joinConversation, leaveConversation, setTyping],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketValue {
  const value = useContext(SocketContext);
  if (!value) throw new Error('useSocket must be used inside SocketProvider');
  return value;
}

/** Subscribes to a socket event for as long as the component is mounted. */
export function useSocketEvent<T = unknown>(event: string, handler: (payload: T) => void): void {
  const { on, status } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    // Re-subscribe on reconnect: the previous socket instance is gone.
    if (status !== 'live') return;
    return on<T>(event, (payload) => handlerRef.current(payload));
  }, [event, on, status]);
}

/**
 * Debounced typing signal. Fires `typing: true` on the first keystroke and
 * `typing: false` once input stops, rather than on every character.
 */
export function useTypingSignal(conversationId: string | null) {
  const { setTyping } = useSocket();
  const activeRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (activeRef.current && conversationId) {
      activeRef.current = false;
      setTyping(conversationId, false);
    }
  }, [conversationId, setTyping]);

  const signal = useCallback(() => {
    if (!conversationId) return;
    if (!activeRef.current) {
      activeRef.current = true;
      setTyping(conversationId, true);
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(stop, 2200);
  }, [conversationId, setTyping, stop]);

  useEffect(() => stop, [stop]);

  return { signal, stop };
}
