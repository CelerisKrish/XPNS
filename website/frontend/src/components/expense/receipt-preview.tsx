export function ReceiptPreview({ src, mime }: { src: string; mime: string }) {
  if (mime === "application/pdf") {
    return <iframe src={src} title="Bill" className="h-[360px] w-full rounded-lg border border-line bg-surface sm:h-[520px]" />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block">
      <img src={src} alt="Bill" className="max-h-[320px] w-full rounded-lg border border-line bg-surface object-contain sm:max-h-[520px]" />
    </a>
  );
}
