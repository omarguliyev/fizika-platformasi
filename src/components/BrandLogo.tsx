import Image from "next/image";
import Link from "next/link";

type BrandLogoProps = {
  className?: string;
  imageClassName?: string;
  showName?: boolean;
};

export function BrandLogo({
  className = "",
  imageClassName = "h-9 w-9",
  showName = false,
}: BrandLogoProps) {
  return (
    <Link
      href="/"
      aria-label="Fizika Platforması ana səhifə"
      className={`inline-flex shrink-0 items-center gap-2 ${className}`}
    >
      <Image
        src="/atom-logo.png"
        alt="Fizika Platforması atom loqosu"
        width={40}
        height={40}
        className={`${imageClassName} rounded-md bg-white object-contain p-1`}
      />
      {showName && <span className="font-semibold text-foreground">Fizika Platforması</span>}
    </Link>
  );
}
