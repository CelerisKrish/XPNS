/** A small, consistent line-icon set: 20px grid, 1.6 stroke, round joins. Decorative only. */
import type { ReactNode, SVGProps } from "react";

function Icon({ children, ...props }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

type P = SVGProps<SVGSVGElement>;

export const ReceiptIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 2.75h10v14.5l-1.67-1-1.66 1-1.67-1-1.67 1-1.66-1-1.67 1z" />
    <path d="M7.5 7h5M7.5 10h5M7.5 13h3" />
  </Icon>
);
export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Icon>
);
export const BriefcaseIcon = (p: P) => (
  <Icon {...p}>
    <rect x="2.75" y="6" width="14.5" height="10.25" rx="2" />
    <path d="M7 6V4.75A1 1 0 0 1 8 3.75h4a1 1 0 0 1 1 1V6M2.75 10.5h14.5" />
  </Icon>
);
export const DownloadIcon = (p: P) => (
  <Icon {...p}>
    <path d="M10 3v9.5M6.25 9 10 12.75 13.75 9M3.5 16.5h13" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="m4.5 10.5 3.5 3.5 7.5-8" />
  </Icon>
);
export const InboxIcon = (p: P) => (
  <Icon {...p}>
    <path d="M2.75 11.5 5 4.25h10l2.25 7.25v4.25H2.75z" />
    <path d="M2.75 11.5h4l1 2h4.5l1-2h4" />
  </Icon>
);
export const UsersIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="7.5" cy="7" r="2.75" />
    <path d="M2.75 16.25c.6-2.6 2.4-4 4.75-4s4.15 1.4 4.75 4M13 4.5a2.6 2.6 0 0 1 0 5M14.5 12.5c1.4.5 2.4 1.7 2.75 3.75" />
  </Icon>
);
export const KeyIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="6.5" cy="13.5" r="3.25" />
    <path d="m8.8 11.2 7.45-7.45M13.5 6.5l2 2M11.75 8.25l1.5 1.5" />
  </Icon>
);
export const LogoutIcon = (p: P) => (
  <Icon {...p}>
    <path d="M8 3.25H4.75a1 1 0 0 0-1 1v11.5a1 1 0 0 0 1 1H8M12.5 6.5 16 10l-3.5 3.5M16 10H7.5" />
  </Icon>
);
export const CameraIcon = (p: P) => (
  <Icon {...p}>
    <path d="M2.75 6.75a1.5 1.5 0 0 1 1.5-1.5h2l1.25-1.75h5L13.75 5.25h2a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4.25a1.5 1.5 0 0 1-1.5-1.5z" />
    <circle cx="10" cy="10.5" r="3" />
  </Icon>
);
export const UploadIcon = (p: P) => (
  <Icon {...p}>
    <path d="M10 13V3.5M6.25 7 10 3.25 13.75 7M3.5 16.5h13" />
  </Icon>
);
export const PencilIcon = (p: P) => (
  <Icon {...p}>
    <path d="m12.75 3.75 3.5 3.5L7.5 16H4v-3.5z" />
  </Icon>
);
export const MenuIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
  </Icon>
);
export const SearchIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="9" cy="9" r="5.25" />
    <path d="m13 13 3.75 3.75" />
  </Icon>
);
export const ChevronLeftIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 4.5 6.5 10l5.5 5.5" />
  </Icon>
);
export const ChevronRightIcon = (p: P) => (
  <Icon {...p}>
    <path d="m8 4.5 5.5 5.5L8 15.5" />
  </Icon>
);
export const ArrowRightIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
  </Icon>
);
export const EyeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M2.25 10S5 4.75 10 4.75 17.75 10 17.75 10 15 15.25 10 15.25 2.25 10 2.25 10z" />
    <circle cx="10" cy="10" r="2.5" />
  </Icon>
);
export const EyeOffIcon = (p: P) => (
  <Icon {...p}>
    <path d="M8.2 5a7.6 7.6 0 0 1 1.8-.25c5 0 7.75 5.25 7.75 5.25a13 13 0 0 1-2.1 2.8M5.4 6.4C3.4 7.8 2.25 10 2.25 10S5 15.25 10 15.25a7.3 7.3 0 0 0 3.6-.95M8.2 8.2a2.5 2.5 0 0 0 3.6 3.6M3 3l14 14" />
  </Icon>
);
export const SheetIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3" y="3" width="14" height="14" rx="2" />
    <path d="M3 7.75h14M3 12.25h14M8 7.75V17" />
  </Icon>
);
export const MailIcon = (p: P) => (
  <Icon {...p}>
    <rect x="2.75" y="4.5" width="14.5" height="11" rx="2" />
    <path d="m3.5 5.5 6.5 5 6.5-5" />
  </Icon>
);
export const LockIcon = (p: P) => (
  <Icon {...p}>
    <rect x="4" y="8.75" width="12" height="8.5" rx="2" />
    <path d="M6.75 8.75V6.5a3.25 3.25 0 0 1 6.5 0v2.25" />
  </Icon>
);
