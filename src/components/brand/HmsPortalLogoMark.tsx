const logoMarkSrc = `${import.meta.env.BASE_URL}images/hms-mark.svg`;

type HmsPortalLogoMarkProps = {
  className?: string;
  alt?: string;
};

/** HMS Portal mark for the navy sidebar. */
export function HmsPortalLogoMark({ className, alt = 'HMS Portal' }: HmsPortalLogoMarkProps) {
  return (
    <img
      src={logoMarkSrc}
      alt={alt}
      className={className}
      draggable={false}
    />
  );
}
