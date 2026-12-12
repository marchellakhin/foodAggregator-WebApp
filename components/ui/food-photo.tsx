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
  return (
    <div
      role="img"
      aria-label={alt}
      className={`bg-rasora-soft-green bg-cover bg-center ${className}`}
      style={{
        backgroundImage: `url("${imageUrl}")`,
        backgroundPosition: position,
      }}
    />
  );
}
