"use client";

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

  return (
    <img
      alt={alt}
      src={imageUrl}
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      style={{ objectPosition: position }}
    />
  );
}
