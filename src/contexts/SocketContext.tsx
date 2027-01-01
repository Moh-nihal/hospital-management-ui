import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import io, { Socket } from "socket.io-client";
import { isAuthenticated, getJwtToken, getCurrentUser } from "@/lib/authService";
import { STORAGE_KEYS } from "@/lib/storageKeys";

interface SocketContextType {
  socket: Socket | null;
  externalSocket: Socket | null;
  connected: boolean;
  emit: (eventName: string, payload: any) => void;
  addListener: (eventName: string, callback: (data: any) => void) => void;
  removeListener: (eventName: string, callback: (data: any) => void) => void;
}

const SocketContext = createContext<SocketContextType | null>(null);

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
};

/** Optional service token for the secondary chat server. Never commit a real value. */
const EXTERNAL_SOCKET_TOKEN = import.meta.env.VITE_EXTERNAL_SOCKET_TOKEN || "";

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [primaryConnected, setPrimaryConnected] = useState(false);
  const [externalConnected, setExternalConnected] = useState(false);

  const primarySocketRef = useRef<Socket | null>(null);
  const externalSocketRef = useRef<Socket | null>(null);

  const listenersRef = useRef<Map<string, Set<(data: any) => void>>>(new Map());
  const isAuthed = isAuthenticated();

  const addListener = useCallback((eventName: string, callback: (data: any) => void) => {
    if (!listenersRef.current.has(eventName)) {
      listenersRef.current.set(eventName, new Set());
    }
    listenersRef.current.get(eventName)!.add(callback);
    
    if (primarySocketRef.current) {
      primarySocketRef.current.on(eventName, callback);
    }
    if (externalSocketRef.current) {
      externalSocketRef.current.on(eventName, callback);
    }
  }, []);

  const removeListener = useCallback((eventName: string, callback: (data: any) => void) => {
    const set = listenersRef.current.get(eventName);
    if (set) {
      set.delete(callback);
    }
    if (primarySocketRef.current) {
      primarySocketRef.current.off(eventName, callback);
    }
    if (externalSocketRef.current) {
      externalSocketRef.current.off(eventName, callback);
    }
  }, []);

  const emit = useCallback((eventName: string, payload: any) => {
    let emitted = false;
    if (primarySocketRef.current?.connected) {
      primarySocketRef.current.emit(eventName, payload);
      emitted = true;
    }
    if (externalSocketRef.current?.connected) {
      externalSocketRef.current.emit(eventName, payload);
      emitted = true;
    }
    if (!emitted) {
      console.warn("No active socket connection. Event not emitted:", eventName);
    }
  }, []);

  useEffect(() => {
    if (!isAuthed) {
      // Disconnect both sockets
      if (primarySocketRef.current) {
        console.log("[SocketContext] Disconnecting primary socket");
        primarySocketRef.current.disconnect();
        primarySocketRef.current = null;
      }
      if (externalSocketRef.current) {
        console.log("[SocketContext] Disconnecting external socket");
        externalSocketRef.current.disconnect();
        externalSocketRef.current = null;
      }
      setPrimaryConnected(false);
      setExternalConnected(false);
      return;
    }

    const user = getCurrentUser();
    if (!user) return;

    const tenantId = localStorage.getItem("tenantId") || "";
    const externalSocketServer = localStorage.getItem("externalSocketServer") || "";
    const externalToken = localStorage.getItem("externalToken") || "";
    const jwt = getJwtToken() || "";

    const username = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email;
    const userId = localStorage.getItem(STORAGE_KEYS.USER_ID) || user.id || "";
    const email = user.email || "";

    const lid = localStorage.getItem("user_details_Location_GDID") || 
                localStorage.getItem("user_details_LocationGDID") || 
                localStorage.getItem("user_details_location_gdid") || 
                localStorage.getItem("user_details_LocationID") || 
                localStorage.getItem("user_details_LocationId") || 
                localStorage.getItem("user_details_location_id") || 
                localStorage.getItem("user_details_locationId") || 
                localStorage.getItem("user_details_lid") || 
                localStorage.getItem("user_details_Location") || 
                localStorage.getItem("user_details_location") || 
                localStorage.getItem("user_details_Network_GDID") || 
                localStorage.getItem("user_details_Organization_GDID") || 
                "";

    // Common function to register auth events
    const initSocketSession = (socket: Socket) => {
      // 1. Emit platform_user authentication event
      socket.emit("platform_user", {
        username,
        email,
        id: userId,
        auth_token: externalToken || jwt,
        tid: tenantId,
      });

      // 2. Emit ls_switch event
      socket.emit("ls_switch", {
        lid,
        tid: tenantId,
      });
    };

    // ==========================================
    // 1. CONNECT PRIMARY CHAT SOCKET (chat)
    // ==========================================
    const primaryUrl = import.meta.env.VITE_SOCKET_URL || "";
    if (!primaryUrl) return; // realtime chat is optional
    console.log("[SocketContext] Connecting primary socket to:", primaryUrl);

    const primarySocket = io(primaryUrl, {
      query: {
        authorization: externalToken || jwt,
        tenent_id: tenantId,
        EIO: "3",
        transport: "websocket",
      },
      transports: ["websocket"],
      secure: true,
      reconnection: true,
      reconnectionAttempts: 20,
      reconnectionDelay: 2000,
      timeout: 300000,
    });

    primarySocketRef.current = primarySocket;

    primarySocket.on("connect", () => {
      console.log("[SocketContext] Primary socket connected:", primarySocket.id);
      setPrimaryConnected(true);
      initSocketSession(primarySocket);
    });

    primarySocket.on("disconnect", (reason) => {
      console.log("[SocketContext] Primary socket disconnected:", reason);
      setPrimaryConnected(false);
    });

    primarySocket.on("connect_error", (error) => {
      console.error("[SocketContext] Primary socket connection error:", error);
      setPrimaryConnected(false);
    });

    // ==========================================
    // 2. CONNECT EXTERNAL SOCKET (chat)
    // ==========================================
    if (externalSocketServer) {
      console.log("[SocketContext] Connecting external socket to:", externalSocketServer);

      const externalSocket = io(externalSocketServer, {
        query: {
          token: EXTERNAL_SOCKET_TOKEN,
          EIO: "3",
          transport: "websocket",
        },
        transports: ["websocket"],
        secure: true,
        reconnection: true,
        reconnectionAttempts: 20,
        reconnectionDelay: 2000,
        timeout: 300000,
      });

      externalSocketRef.current = externalSocket;

      externalSocket.on("connect", () => {
        console.log("[SocketContext] External socket connected:", externalSocket.id);
        setExternalConnected(true);
        initSocketSession(externalSocket);
      });

      externalSocket.on("disconnect", (reason) => {
        console.log("[SocketContext] External socket disconnected:", reason);
        setExternalConnected(false);
      });

      externalSocket.on("connect_error", (error) => {
        console.error("[SocketContext] External socket connection error:", error);
        setExternalConnected(false);
      });
    }

    // Register all active context listeners to both new sockets
    listenersRef.current.forEach((callbacks, event) => {
      callbacks.forEach((cb) => {
        primarySocket.on(event, cb);
        if (externalSocketRef.current) {
          externalSocketRef.current.on(event, cb);
        }
      });
    });

    return () => {
      console.log("[SocketContext] Cleaning up both socket connections");
      if (primarySocketRef.current) {
        primarySocketRef.current.disconnect();
        primarySocketRef.current = null;
      }
      if (externalSocketRef.current) {
        externalSocketRef.current.disconnect();
        externalSocketRef.current = null;
      }
      setPrimaryConnected(false);
      setExternalConnected(false);
    };
  }, [isAuthed]);

  const connected = primaryConnected || externalConnected;
  const value = useMemo<SocketContextType>(
    () => ({
      socket: primarySocketRef.current,
      externalSocket: externalSocketRef.current,
      connected,
      emit,
      addListener,
      removeListener,
    }),
    // Socket refs are read on each connect/disconnect toggle, which is when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connected, primaryConnected, externalConnected, emit, addListener, removeListener],
  );

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
};
