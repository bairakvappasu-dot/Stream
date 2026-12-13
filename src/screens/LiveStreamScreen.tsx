import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  LogIn,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Play,
  Radio,
  Send,
  Share2,
  Trash2,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import {
  createLiveRoom,
  createSharedPost,
  deleteSharedPost,
  endLiveRoom,
  sendRoomChatMessage,
  signInWithGoogle,
  subscribeLiveRooms,
  subscribeRoomMessages,
  subscribeSharedPosts,
  updateRoomViewerCount,
  type CloudRoomMessage,
  type CloudSharedPost,
  type CloudStreamRoom,
} from '@/services/firebase';
import { createSyntheticVideoStream } from '@/services/syntheticMedia';
import type { MediaItem } from '@/types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const LiveStreamScreen: React.FC<{
  initialRoomId?: string;
  initialMediaId?: string;
}> = ({ initialRoomId, initialMediaId }) => {
  const authUser = useAppStore((s) => s.authUser);
  const goBack = useAppStore((s) => s.goBack);
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);

  const [rooms, setRooms] = useState<CloudStreamRoom[]>([]);
  const [sharedPosts, setSharedPosts] = useState<CloudSharedPost[]>([]);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);

  const [activeRoom, setActiveRoom] = useState<CloudStreamRoom | null>(null);
  const [messages, setMessages] = useState<CloudRoomMessage[]>([]);
  const [chatText, setChatText] = useState('');

  // Create room form
  const [roomTitle, setRoomTitle] = useState('தமிழ் திரை Watch Party');
  const [roomMode, setRoomMode] = useState<'webrtc-live' | 'watch-party'>(
    initialMediaId ? 'watch-party' : 'webrtc-live'
  );
  const [selectedMediaId, setSelectedMediaId] = useState(initialMediaId || 'mov-001');
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Share post form
  const [shareNote, setShareNote] = useState('');
  const [shareMediaId, setShareMediaId] = useState(initialMediaId || 'mov-001');
  const [sharingPost, setSharingPost] = useState(false);

  // WebRTC state
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const selfPeerIdRef = useRef(`peer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const synthStopRef = useRef<(() => void) | null>(null);

  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [liveViewerCount, setLiveViewerCount] = useState(1);
  const [rtcStatus, setRtcStatus] = useState<string>('Ready');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void db.media.limit(24).toArray().then(setMediaList);
  }, []);

  // Subscribe to Firestore live rooms and community shared posts when signed in
  useEffect(() => {
    if (!authUser) {
      setRooms([]);
      setSharedPosts([]);
      return;
    }
    const unsubRooms = subscribeLiveRooms(
      (list) => {
        setRooms(list);
        if (initialRoomId && !activeRoom) {
          const found = list.find((r) => r.id === initialRoomId);
          if (found) setActiveRoom(found);
        }
      },
      (err) => console.error(err)
    );
    const unsubPosts = subscribeSharedPosts(
      (list) => setSharedPosts(list),
      (err) => console.error(err)
    );
    return () => {
      unsubRooms();
      unsubPosts();
    };
  }, [authUser, initialRoomId, activeRoom]);

  // Subscribe to active room messages
  useEffect(() => {
    if (!authUser || !activeRoom) {
      setMessages([]);
      return;
    }
    const unsubMsgs = subscribeRoomMessages(
      activeRoom.id,
      setMessages,
      (err) => console.error(err)
    );
    return () => unsubMsgs();
  }, [authUser, activeRoom]);

  const stopAllMediaAndRtc = () => {
    synthStopRef.current?.();
    synthStopRef.current = null;
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    for (const pc of peersRef.current.values()) {
      pc.close();
    }
    peersRef.current.clear();
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'leave-room' }));
        }
        wsRef.current.close();
      } catch {
        // ignore close error
      }
      wsRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  };

  useEffect(() => {
    return () => {
      stopAllMediaAndRtc();
    };
  }, []);

  const connectRoomSignaling = (room: CloudStreamRoom, role: 'host' | 'viewer') => {
    stopAllMediaAndRtc();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/rtc`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const createPeer = (remotePeerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(remotePeerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'rtc:ice',
              targetPeerId: remotePeerId,
              candidate: ev.candidate,
            })
          );
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (stream && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
          void remoteVideoRef.current.play().catch(() => {});
          setRtcStatus('Connected live via WebRTC');
        }
      };

      return pc;
    };

    ws.onopen = () => {
      setRtcStatus(role === 'host' ? 'Broadcasting live via WebRTC' : 'Connected to room');
      ws.send(
        JSON.stringify({
          type: 'join-room',
          roomId: room.id,
          peerId: selfPeerIdRef.current,
          displayName: authUser?.displayName || 'SPIDY Member',
          role,
        })
      );
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type: string;
          peerId?: string;
          fromPeerId?: string;
          viewerCount?: number;
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
          action?: 'play' | 'pause';
          positionSec?: number;
        };

        if (typeof msg.viewerCount === 'number') {
          setLiveViewerCount(msg.viewerCount);
          if (role === 'host') {
            void updateRoomViewerCount(room.id, msg.viewerCount).catch(() => {});
          }
        }

        if (msg.type === 'peer:joined' && role === 'host' && msg.peerId) {
          const pc = createPeer(msg.peerId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(
            JSON.stringify({
              type: 'rtc:offer',
              targetPeerId: msg.peerId,
              sdp: offer,
            })
          );
        } else if (msg.type === 'rtc:offer' && msg.fromPeerId && msg.sdp) {
          const pc = createPeer(msg.fromPeerId);
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(
            JSON.stringify({
              type: 'rtc:answer',
              targetPeerId: msg.fromPeerId,
              sdp: answer,
            })
          );
        } else if (msg.type === 'rtc:answer' && msg.fromPeerId && msg.sdp) {
          const pc = peersRef.current.get(msg.fromPeerId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          }
        } else if (msg.type === 'rtc:ice' && msg.fromPeerId && msg.candidate) {
          const pc = peersRef.current.get(msg.fromPeerId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          }
        } else if (msg.type === 'peer:left' && msg.peerId) {
          const pc = peersRef.current.get(msg.peerId);
          pc?.close();
          peersRef.current.delete(msg.peerId);
        } else if (msg.type === 'party:sync' && remoteVideoRef.current) {
          if (msg.action === 'pause') remoteVideoRef.current.pause();
          else void remoteVideoRef.current.play().catch(() => {});
        }
      } catch {
        // ignore malformed signaling packet
      }
    };

    ws.onerror = () => {
      setRtcStatus('Signaling disconnected');
    };
  };

  const handleStartRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      showToast('Please sign in with Google first', 'amber');
      return;
    }
    setCreatingRoom(true);
    try {
      const room = await createLiveRoom({
        title: roomTitle,
        mode: roomMode,
        mediaId: roomMode === 'watch-party' ? selectedMediaId : undefined,
      });

      let stream: MediaStream | null = null;
      if (roomMode === 'webrtc-live') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          const picked = mediaList.find((m) => m.id === selectedMediaId);
          const synth = createSyntheticVideoStream(
            roomTitle,
            picked?.titleEn || 'SPIDY WebRTC Live Studio',
            'WebRTC Camera Fallback Stream',
            '#16A34A'
          );
          synthStopRef.current = synth.stop;
          stream = synth.stream;
          showToast('Camera unavailable — broadcasting SPIDY Live Canvas stream', 'amber');
        }
      } else {
        const picked = mediaList.find((m) => m.id === selectedMediaId);
        const synth = createSyntheticVideoStream(
          picked?.titleTa || roomTitle,
          picked?.titleEn || 'Watch Party',
          `Watch Party Host: ${authUser.displayName}`,
          picked?.accentColor || '#16A34A'
        );
        synthStopRef.current = synth.stop;
        stream = synth.stream;
      }

      setActiveRoom(room);
      connectRoomSignaling(room, 'host');
      localStreamRef.current = stream;
      window.setTimeout(() => {
        if (localVideoRef.current && stream) {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => {});
        }
      }, 60);
      showToast('Live WebRTC room started!', 'emerald');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start room', 'error');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinRoom = (room: CloudStreamRoom) => {
    setActiveRoom(room);
    const isHost = room.hostId === authUser?.uid;
    connectRoomSignaling(room, isHost ? 'host' : 'viewer');
    if (room.mode === 'watch-party' && !isHost) {
      const picked = mediaList.find((m) => m.id === room.mediaId);
      const synth = createSyntheticVideoStream(
        picked?.titleTa || room.title,
        picked?.titleEn || 'Watch Party',
        `Synced Watch Party · Host: ${room.hostName}`,
        picked?.accentColor || '#F59E0B'
      );
      synthStopRef.current = synth.stop;
      window.setTimeout(() => {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = synth.stream;
          void remoteVideoRef.current.play().catch(() => {});
        }
      }, 60);
    }
  };

  const handleLeaveOrEndRoom = async () => {
    if (!activeRoom) return;
    const isHost = activeRoom.hostId === authUser?.uid;
    stopAllMediaAndRtc();
    if (isHost) {
      await endLiveRoom(activeRoom.id).catch(() => {});
    }
    setActiveRoom(null);
    setRtcStatus('Ready');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatText.trim()) return;
    const txt = chatText.trim();
    setChatText('');
    try {
      await sendRoomChatMessage(activeRoom.id, txt);
    } catch {
      showToast('Unable to send message', 'error');
    }
  };

  const handleSharePick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      showToast('Sign in with Google to share posts', 'amber');
      return;
    }
    const picked = mediaList.find((m) => m.id === shareMediaId);
    if (!picked) return;
    setSharingPost(true);
    try {
      await createSharedPost({
        mediaId: picked.id,
        mediaTitle: `${picked.titleTa} (${picked.titleEn})`,
        note: shareNote.trim() || `Must watch ${picked.titleEn} on SPIDY STREAM!`,
      });
      setShareNote('');
      showToast('Shared to SPIDY Community!', 'emerald');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Share failed', 'error');
    } finally {
      setSharingPost(false);
    }
  };

  const toggleScreenShare = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return;
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const videoTrack = displayStream.getVideoTracks()[0];
      if (!videoTrack) return;
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(videoTrack);
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }
      localStreamRef.current = displayStream;
      showToast('Screen sharing live via WebRTC', 'emerald');
    } catch {
      showToast('Screen share cancelled', 'neutral');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={goBack}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-black/10 dark:border-white/10 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold truncate">WebRTC Live & Watch Party</h1>
            <p className="text-xs text-neutral-500 truncate">
              Real-time P2P streaming, room chat & community social picks
            </p>
          </div>
        </div>
      </div>

      {!authUser ? (
        <div className="rounded-2xl border border-[#16A34A]/35 bg-[#16A34A]/10 p-5 space-y-3 text-center">
          <Radio className="w-8 h-8 text-[#16A34A] mx-auto" />
          <h2 className="text-base font-bold">Sign in for Live Streaming & Social Sync</h2>
          <p className="text-xs text-neutral-600 dark:text-neutral-300 max-w-md mx-auto">
            Connect with Google to host WebRTC live rooms, join synchronized Tamil watch parties, chat live, and share favorites.
          </p>
          <button
            type="button"
            disabled={signingIn}
            onClick={async () => {
              setAuthError(null);
              setSigningIn(true);
              try {
                await signInWithGoogle();
                showToast('Signed in with Google!', 'emerald');
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Sign-in cancelled or blocked';
                setAuthError(msg);
                showToast(msg, 'error');
              } finally {
                setSigningIn(false);
              }
            }}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
          {authError && (
            <p className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-500 dark:text-red-400 text-left max-w-md mx-auto break-words">
              {authError}
            </p>
          )}
        </div>
      ) : activeRoom ? (
        <div className="space-y-4">
          {/* Active Room Stage */}
          <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-black">
            <div className="relative aspect-video w-full">
              {activeRoom.hostId === authUser.uid ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  controls
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute top-3 left-3 flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold uppercase">
                  LIVE
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-mono-tabular inline-flex items-center gap-1">
                  <Users className="w-3 h-3" /> {liveViewerCount}
                </span>
              </div>
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                <div className="bg-black/70 backdrop-blur-sm rounded-xl px-3 py-1.5 text-white min-w-0">
                  <p className="text-xs font-bold truncate">{activeRoom.title}</p>
                  <p className="text-[10px] text-neutral-300 truncate">
                    Host: {activeRoom.hostName} · {rtcStatus}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeRoom.hostId === authUser.uid && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !micOn;
                          setMicOn(next);
                          localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
                        }}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-black/70 text-white flex items-center justify-center"
                        aria-label="Toggle Mic"
                      >
                        {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-red-400" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !camOn;
                          setCamOn(next);
                          localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
                        }}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-black/70 text-white flex items-center justify-center"
                        aria-label="Toggle Camera"
                      >
                        {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4 text-red-400" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleScreenShare()}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-black/70 text-white flex items-center justify-center"
                        aria-label="Share Screen"
                      >
                        <MonitorUp className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleLeaveOrEndRoom()}
                    className="min-h-[38px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold"
                  >
                    {activeRoom.hostId === authUser.uid ? 'End Live' : 'Leave'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Live Room Chat */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#16A34A]" />
              <span>Live Room Chat</span>
            </h2>
            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
              {messages.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center">
                  Say Vanakkam! Start the live conversation below.
                </p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="text-xs bg-black/5 dark:bg-white/5 rounded-xl px-3 py-2">
                    <span className="font-bold text-[#16A34A] mr-2">{m.senderName}:</span>
                    <span className="text-neutral-800 dark:text-neutral-200">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
              />
              <button
                type="submit"
                disabled={!chatText.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>
      ) : (
        <>
          {/* Go Live / Start Watch Party */}
          <form
            onSubmit={(e) => void handleStartRoom(e)}
            className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-3"
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#16A34A]" />
              <span>Start Live Broadcast or Watch Party</span>
            </h2>

            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder="Room title..."
              className="w-full min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRoomMode('webrtc-live')}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                  roomMode === 'webrtc-live' ? 'bg-[#16A34A] text-white' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                WebRTC Camera Live
              </button>
              <button
                type="button"
                onClick={() => setRoomMode('watch-party')}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                  roomMode === 'watch-party' ? 'bg-[#F59E0B] text-black' : 'bg-black/5 dark:bg-white/10'
                }`}
              >
                Sync Watch Party
              </button>
            </div>

            {roomMode === 'watch-party' && (
              <select
                value={selectedMediaId}
                onChange={(e) => setSelectedMediaId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
              >
                {mediaList.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#121816]">
                    {m.titleTa} ({m.titleEn})
                  </option>
                ))}
              </select>
            )}

            <button
              type="submit"
              disabled={creatingRoom || !roomTitle.trim()}
              className="w-full min-h-[44px] rounded-xl bg-[#16A34A] text-white text-xs font-bold hover:bg-[#15803D] disabled:opacity-50"
            >
              {creatingRoom ? 'Starting Room...' : 'Go Live Now'}
            </button>
          </form>

          {/* Active Live Rooms */}
          <section className="space-y-2.5">
            <h2 className="text-sm font-bold">Active Live Rooms ({rooms.length})</h2>
            {rooms.length === 0 ? (
              <p className="rounded-2xl border border-black/10 dark:border-white/10 p-4 text-xs text-neutral-500">
                No active live sessions right now. Start one above!
              </p>
            ) : (
              <div className="space-y-2">
                {rooms.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{r.title}</p>
                      <p className="text-[11px] text-neutral-500 truncate">
                        Host: {r.hostName} · {r.mode === 'watch-party' ? 'Watch Party' : 'WebRTC Live'} ·{' '}
                        {r.viewerCount} watching
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJoinRoom(r)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Join</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Community Social Share Feed */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#F59E0B]" />
              <span>SPIDY Community Recommendations</span>
            </h2>

            <form
              onSubmit={(e) => void handleSharePick(e)}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-4 space-y-2.5"
            >
              <select
                value={shareMediaId}
                onChange={(e) => setShareMediaId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
              >
                {mediaList.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#121816]">
                    {m.titleTa} — {m.titleEn}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={shareNote}
                  onChange={(e) => setShareNote(e.target.value)}
                  placeholder="Share why you loved this Tamil pick..."
                  className="flex-1 min-h-[40px] rounded-xl border border-black/10 dark:border-white/10 bg-transparent px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={sharingPost}
                  className="min-h-[40px] px-4 rounded-xl bg-[#F59E0B] text-black text-xs font-bold shrink-0"
                >
                  {sharingPost ? '...' : 'Share'}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {sharedPosts.map((post) => (
                <div
                  key={post.id}
                  className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#121816] p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-bold text-[#16A34A]">{post.authorName}</p>
                    <p className="text-sm font-semibold truncate">{post.mediaTitle}</p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">{post.note}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate({ name: 'detail', mediaId: post.mediaId })}
                      className="min-h-[36px] px-3 rounded-lg bg-[#16A34A]/15 text-[#16A34A] text-xs font-semibold"
                    >
                      Open
                    </button>
                    {post.authorId === authUser.uid && (
                      <button
                        type="button"
                        onClick={() => void deleteSharedPost(post.id)}
                        aria-label="Delete post"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
