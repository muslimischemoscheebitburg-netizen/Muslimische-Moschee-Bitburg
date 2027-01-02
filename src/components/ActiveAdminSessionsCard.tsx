import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, UserMinus, Users } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { Lang } from '../types';
import {
  ActiveAdminSession,
  apiAdminListSessions,
  apiAdminRevokeSession,
} from '../utils/api';

interface ActiveAdminSessionsCardProps {
  lang: Lang;
  cloudOnline: boolean;
  hasDb: boolean;
  currentAdminName: string;
  onForceLogout: (reason?: string) => void;
  onNotify: (msg: string) => void;
}

function formatLastSeen(ts: number, lang: Lang, activeNowLabel: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 120) return activeNowLabel;
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-DE' : lang === 'en' ? 'en-GB' : 'de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export const ActiveAdminSessionsCard: React.FC<ActiveAdminSessionsCardProps> = ({
  lang,
  cloudOnline,
  hasDb,
  currentAdminName,
  onForceLogout,
  onNotify,
}) => {
  const t = UI_TEXT[lang];
  const [sessions, setSessions] = useState<ActiveAdminSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    if (!cloudOnline || !hasDb) return;
    setLoading(true);
    try {
      const res = await apiAdminListSessions();
      if (res.unauthorized) {
        onForceLogout(t.admSessionsLoggedOut);
        return;
      }
      setSessions(res.sessions);
    } catch {
      // Keep last known list if temporarily offline
    } finally {
      setLoading(false);
    }
  }, [cloudOnline, hasDb, onForceLogout, t.admSessionsLoggedOut]);

  useEffect(() => {
    if (!cloudOnline || !hasDb) return;
    void loadSessions();
    const timer = window.setInterval(() => {
      void loadSessions();
    }, 20000);
    return () => window.clearInterval(timer);
  }, [cloudOnline, hasDb, loadSessions]);

  const handleKick = async (session: ActiveAdminSession) => {
    if (busyId) return;
    setBusyId(session.id);
    try {
      const res = await apiAdminRevokeSession(session.id);
      if (res.unauthorized || res.selfRevoked) {
        onForceLogout(t.admSessionsLoggedOut);
        return;
      }
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== session.id));
        onNotify(t.admSessionsKickedToast);
      }
    } catch {
      onNotify(t.cfSaveErr);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="card-modern p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg accent-bg-soft accent-text">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-[#101613]">
                {t.admSessionsTitle}
              </h3>
              {cloudOnline && hasDb && (
                <span className="font-mono-nums text-xs font-semibold accent-text">
                  ({sessions.length})
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#525C56]">{t.admSessionsSub}</p>
          </div>
        </div>
        {cloudOnline && hasDb && (
          <button
            type="button"
            onClick={() => void loadSessions()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 btn-outline-modern px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.admSessionsRefresh}
          </button>
        )}
      </div>

      {!cloudOnline || !hasDb ? (
        <div className="mt-4 rounded-lg border border-[#E1E6E3] bg-[#F7F9F8] p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#101613] truncate">
                {currentAdminName || t.admSessionsUnnamed}
                <span className="ms-2 text-xs font-semibold accent-text">
                  · {t.admSessionsYou}
                </span>
              </p>
              <p className="text-xs text-[#67716B]">{t.admSessionsActiveNow}</p>
            </div>
          </div>
          <p className="text-xs text-[#5E6862] pt-2 border-t border-[#E6ECE9]">
            {t.admSessionsNoDb}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 divide-y divide-[#ECEFED] border border-[#E1E6E3] rounded-xl overflow-hidden bg-white">
            {sessions.length === 0 ? (
              <div className="p-4 text-sm text-[#67716B]">{t.admSessionsEmpty}</div>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-[#101613] break-words">
                        {s.name || t.admSessionsUnnamed}
                      </span>
                      {s.isCurrent && (
                        <span className="text-xs font-semibold accent-text">
                          · {t.admSessionsYou}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#67716B] mt-0.5 font-mono-nums">
                      {s.device} · {formatLastSeen(s.lastSeenAt, lang, t.admSessionsActiveNow)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => void handleKick(s)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    {t.admSessionsKick}
                  </button>
                </div>
              ))
            )}
          </div>
          <p className="mt-3 text-xs text-[#5E6862] leading-relaxed">{t.admSessionsTip}</p>
        </>
      )}
    </section>
  );
};
