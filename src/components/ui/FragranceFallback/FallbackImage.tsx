"use client";

import Image from "next/image";
import { useState } from "react";
import { FragranceFallback } from "./FragranceFallback";

type FallbackImageProps = {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  fill?: boolean;
  loading?: "eager" | "lazy";
  priority?: boolean;
  sizes?: string;
  unoptimized?: boolean;
};

function FallbackImageInner({
  src,
  alt,
  className,
  fallbackClassName,
  fill = false,
  loading,
  priority = false,
  sizes,
  unoptimized = false,
}: FallbackImageProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(src ? "loading" : "error");

  return (
    <>
      {status !== "loaded" ? <FragranceFallback className={fallbackClassName} /> : null}
      {src && status !== "error" ? (
        fill ? (
          <Image
            alt={alt}
            className={className}
            fill
            loading={loading}
            onError={() => setStatus("error")}
            onLoad={() => setStatus("loaded")}
            priority={priority}
            sizes={sizes}
            src={src}
            unoptimized={unoptimized}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={alt}
            className={className}
            loading={loading}
            onError={() => setStatus("error")}
            onLoad={() => setStatus("loaded")}
            src={src}
          />
        )
      ) : null}
    </>
  );
}

/** Renders a perfume card image with the ATHAR emblem behind it when loading, missing, or broken. */
export function FallbackImage(props: FallbackImageProps) {
  return <FallbackImageInner key={props.src ?? "missing"} {...props} />;
}
