/* eslint-disable @next/next/no-img-element -- private blob/API URLs; next/image cannot optimise them */
export function ReceiptPreview({ src, mime }: { src: string; mime: string }) {
  if (mime === "application/pdf") {
    return <iframe src={src} title="Bill" className="h-[520px] w-full rounded-md border border-line bg-surface" />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block">
      <img src={src} alt="Bill" className="max-h-[520px] w-full rounded-md border border-line bg-surface object-contain" />
    </a>
  );
}
