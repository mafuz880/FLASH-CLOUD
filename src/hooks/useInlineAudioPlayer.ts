import { useCallback, useEffect, useRef, useState } from 'react';
import type { CloudFile } from '../types/cloud';
import { buildStorageUrl } from '../utils/cloudLogic';

export interface InlineAudioPlaybackState {
  activeFileId: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  hasError: boolean;
  currentTimeSec: number;
  durationSec: number;
}

const INITIAL_AUDIO_STATE: InlineAudioPlaybackState = {
  activeFileId: null,
  isPlaying: false,
  isBuffering: false,
  hasError: false,
  currentTimeSec: 0,
  durationSec: 0,
};

export function useInlineAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeFileIdRef = useRef<string | null>(null);
  const [state, setState] = useState<InlineAudioPlaybackState>(INITIAL_AUDIO_STATE);

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }
    if (audioRef.current) {
      return audioRef.current;
    }

    const audio = new Audio();
    audio.preload = 'metadata';

    const onLoadStart = () => {
      if (!activeFileIdRef.current) return;
      setState((prev) => ({
        ...prev,
        isBuffering: true,
        hasError: false,
      }));
    };

    const onLoadedMetadata = () => {
      if (!activeFileIdRef.current) return;
      const nextDuration = Number.isFinite(audio.duration) ? audio.duration : 0;
      setState((prev) => ({
        ...prev,
        durationSec: nextDuration,
        isBuffering: false,
      }));
    };

    const onPlaying = () => {
      if (!activeFileIdRef.current) return;
      const nextDuration = Number.isFinite(audio.duration) ? audio.duration : 0;
      setState((prev) => ({
        ...prev,
        isPlaying: true,
        isBuffering: false,
        hasError: false,
        durationSec: nextDuration || prev.durationSec,
      }));
    };

    const onPause = () => {
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isBuffering: false,
      }));
    };

    const onWaiting = () => {
      if (!activeFileIdRef.current || audio.paused) return;
      setState((prev) => ({
        ...prev,
        isBuffering: true,
      }));
    };

    const onTimeUpdate = () => {
      if (!activeFileIdRef.current) return;
      const nextTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const nextDuration = Number.isFinite(audio.duration) ? audio.duration : 0;
      setState((prev) => ({
        ...prev,
        currentTimeSec: nextTime,
        durationSec: nextDuration || prev.durationSec,
      }));
    };

    const onEnded = () => {
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isBuffering: false,
        currentTimeSec: 0,
      }));
    };

    const onError = () => {
      if (!activeFileIdRef.current) return;
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isBuffering: false,
        hasError: true,
      }));
    };

    audio.addEventListener('loadstart', onLoadStart);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('canplay', onLoadedMetadata);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    audioRef.current = audio;
    return audio;
  }, []);

  const stopAudioPlayback = useCallback(() => {
    activeFileIdRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch {
        // Ignore cleanup load failures
      }
    }
    setState(INITIAL_AUDIO_STATE);
  }, []);

  const toggleFilePlayback = useCallback(
    (file: CloudFile) => {
      const audio = ensureAudioElement();
      if (!audio) return;

      const src =
        file.previewUrl && file.previewUrl.startsWith('/assets/')
          ? file.previewUrl
          : buildStorageUrl(file, false);

      if (!src) {
        activeFileIdRef.current = file.id;
        setState({
          activeFileId: file.id,
          isPlaying: false,
          isBuffering: false,
          hasError: true,
          currentTimeSec: 0,
          durationSec: 0,
        });
        return;
      }

      if (activeFileIdRef.current === file.id && !state.hasError) {
        if (!audio.paused) {
          audio.pause();
          return;
        }
        setState((prev) => ({ ...prev, isBuffering: true, hasError: false }));
        void audio.play().catch(() => {
          setState((prev) => ({
            ...prev,
            isPlaying: false,
            isBuffering: false,
            hasError: true,
          }));
        });
        return;
      }

      audio.pause();
      activeFileIdRef.current = file.id;
      setState({
        activeFileId: file.id,
        isPlaying: false,
        isBuffering: true,
        hasError: false,
        currentTimeSec: 0,
        durationSec: 0,
      });

      audio.src = src;
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore if metadata not ready yet
      }

      void audio.play().catch(() => {
        if (activeFileIdRef.current !== file.id) return;
        setState((prev) => ({
          ...prev,
          isPlaying: false,
          isBuffering: false,
          hasError: true,
        }));
      });
    },
    [ensureAudioElement, state.hasError]
  );

  useEffect(() => {
    return () => {
      activeFileIdRef.current = null;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        try {
          audio.load();
        } catch {
          // Ignore
        }
        audioRef.current = null;
      }
    };
  }, []);

  return {
    audioPlayback: state,
    toggleFilePlayback,
    stopAudioPlayback,
  };
}
