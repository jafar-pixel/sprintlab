// A demo picture that may live in the app or in the coach's media storage.
import type { ImgHTMLAttributes } from 'react';
import { isStored, useDemoSrc } from './media';

export function DemoImg({ src, ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string | null | undefined }) {
  const url = useDemoSrc(src);
  if (!url) return null;
  return <img {...rest} src={url} crossOrigin={isStored(src) ? 'anonymous' : undefined} />;
}
