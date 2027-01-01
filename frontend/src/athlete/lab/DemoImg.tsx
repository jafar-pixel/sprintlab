// A demo picture that may live in the app or in the coach's media storage.
// Exercises with a smooth demo video play the video (muted, looping), with the GIF as its poster.
import type { ImgHTMLAttributes } from 'react';
import { isStored, useDemoSrc } from './media';
import { demoVideo } from './studioGifs';

export function DemoImg({ src, ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string | null | undefined }) {
  const url = useDemoSrc(src);
  if (!url) return null;
  const video = demoVideo(url);
  if (video) {
    const { className, style, alt, title } = rest;
    return <video className={className} style={style} title={title ?? alt} aria-label={alt} src={video} poster={url} autoPlay muted loop playsInline preload="metadata" />;
  }
  return <img {...rest} src={url} crossOrigin={isStored(src) ? 'anonymous' : undefined} />;
}
