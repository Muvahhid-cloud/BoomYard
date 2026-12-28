/** A small pixel picture, drawn big and sharp. next/image would blur it. */
export function Pixel({
  name,
  alt = '',
  width = 64,
  height = 64,
}: {
  name: string;
  alt?: string;
  width?: number;
  height?: number;
}) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pixel" src={`/media/${name}.png`} alt={alt} width={width} height={height} loading="lazy" />;
}
