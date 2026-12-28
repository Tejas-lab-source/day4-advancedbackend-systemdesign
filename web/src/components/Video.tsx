import { useEffect, useRef } from 'react';

/** React has no srcObject prop, so set it by hand. Muted, or the browser may block autoplay. */
export function Video({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    ref.current!.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted />;
}
