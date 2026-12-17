"use client";

import Image from "next/image";
import { useState } from "react";
import { Utensils } from "lucide-react";

interface FoodPhotoProps {
  imageUrl: string;
  alt: string;
  className?: string;
  position?: string;
}

export default function FoodPhoto({
  alt,
  className = "",
  imageUrl,
  position = "center",
}: FoodPhotoProps) {
  const [failed, setFailed] = useState(false);
  const [prevImageUrl, setPrevImageUrl] = useState(imageUrl);

  if (prevImageUrl !== imageUrl) {
    setPrevImageUrl(imageUrl);
    setFailed(false);
  }

  if (!imageUrl || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-bite-green-soft text-bite-green ${className}`}
      >
        <Utensils aria-hidden="true" size={28} />
      </div>
    );
  }

  const isAbsolutelyPositioned = className.split(/\s+/).includes("absolute");

  return (
    <div
      className={className}
      style={{ position: isAbsolutelyPositioned ? "absolute" : "relative" }}
    >
      <Image
        alt={alt}
        src={imageUrl}
        fill
        unoptimized
        onError={() => setFailed(true)}
        className="object-cover"
        style={{ objectPosition: position }}
        sizes="100vw"
      />
    </div>
  );
}
