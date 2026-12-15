function Icon({ children, ...props }) {
    return (<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>);
}
export const ReceiptIcon = (p) => (<Icon {...p}>
    <path d="M5 2.75h10v14.5l-1.67-1-1.66 1-1.67-1-1.67 1-1.66-1-1.67 1z"/>
    <path d="M7.5 7h5M7.5 10h5M7.5 13h3"/>
  </Icon>);
export const PlusIcon = (p) => (<Icon {...p}>
    <path d="M10 4.5v11M4.5 10h11"/>
  </Icon>);
export const BriefcaseIcon = (p) => (<Icon {...p}>
    <rect x="2.75" y="6" width="14.5" height="10.25" rx="2"/>
    <path d="M7 6V4.75A1 1 0 0 1 8 3.75h4a1 1 0 0 1 1 1V6M2.75 10.5h14.5"/>
  </Icon>);
export const DownloadIcon = (p) => (<Icon {...p}>
    <path d="M10 3v9.5M6.25 9 10 12.75 13.75 9M3.5 16.5h13"/>
  </Icon>);
export const CheckIcon = (p) => (<Icon {...p}>
    <path d="m4.5 10.5 3.5 3.5 7.5-8"/>
  </Icon>);
export const InboxIcon = (p) => (<Icon {...p}>
    <path d="M2.75 11.5 5 4.25h10l2.25 7.25v4.25H2.75z"/>
    <path d="M2.75 11.5h4l1 2h4.5l1-2h4"/>
  </Icon>);
export const UsersIcon = (p) => (<Icon {...p}>
    <circle cx="7.5" cy="7" r="2.75"/>
    <path d="M2.75 16.25c.6-2.6 2.4-4 4.75-4s4.15 1.4 4.75 4M13 4.5a2.6 2.6 0 0 1 0 5M14.5 12.5c1.4.5 2.4 1.7 2.75 3.75"/>
  </Icon>);
export const KeyIcon = (p) => (<Icon {...p}>
    <circle cx="7" cy="13" r="3.75"/>
    <path d="m9.65 10.35 6.6-6.6M14.25 5.75l2 2M12 8l1.6 1.6"/>
  </Icon>);
export const LogoutIcon = (p) => (<Icon {...p}>
    <path d="M8 3.25H4.75a1 1 0 0 0-1 1v11.5a1 1 0 0 0 1 1H8M12.5 6.5 16 10l-3.5 3.5M16 10H7.5"/>
  </Icon>);
export const CameraIcon = (p) => (<Icon {...p}>
    <path d="M2.75 6.75a1.5 1.5 0 0 1 1.5-1.5h2l1.25-1.75h5L13.75 5.25h2a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4.25a1.5 1.5 0 0 1-1.5-1.5z"/>
    <circle cx="10" cy="10.5" r="3"/>
  </Icon>);
export const UploadIcon = (p) => (<Icon {...p}>
    <path d="M10 13V3.5M6.25 7 10 3.25 13.75 7M3.5 16.5h13"/>
  </Icon>);
export const PencilIcon = (p) => (<Icon {...p}>
    <path d="m12.75 3.75 3.5 3.5L7.5 16H4v-3.5z"/>
  </Icon>);
export const MenuIcon = (p) => (<Icon {...p}>
    <path d="M3.5 6h13M3.5 10h13M3.5 14h13"/>
  </Icon>);
export const SearchIcon = (p) => (<Icon {...p}>
    <circle cx="9" cy="9" r="5.25"/>
    <path d="m13 13 3.75 3.75"/>
  </Icon>);
export const ChevronLeftIcon = (p) => (<Icon {...p}>
    <path d="M12 4.5 6.5 10l5.5 5.5"/>
  </Icon>);
export const ChevronRightIcon = (p) => (<Icon {...p}>
    <path d="m8 4.5 5.5 5.5L8 15.5"/>
  </Icon>);
export const ArrowRightIcon = (p) => (<Icon {...p}>
    <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5"/>
  </Icon>);
export const EyeIcon = (p) => (<Icon {...p}>
    <path d="M2.25 10S5 4.75 10 4.75 17.75 10 17.75 10 15 15.25 10 15.25 2.25 10 2.25 10z"/>
    <circle cx="10" cy="10" r="2.5"/>
  </Icon>);
export const EyeOffIcon = (p) => (<Icon {...p}>
    <path d="M8.2 5a7.6 7.6 0 0 1 1.8-.25c5 0 7.75 5.25 7.75 5.25a13 13 0 0 1-2.1 2.8M5.4 6.4C3.4 7.8 2.25 10 2.25 10S5 15.25 10 15.25a7.3 7.3 0 0 0 3.6-.95M8.2 8.2a2.5 2.5 0 0 0 3.6 3.6M3 3l14 14"/>
  </Icon>);
export const SheetIcon = (p) => (<Icon {...p}>
    <rect x="3" y="3" width="14" height="14" rx="2"/>
    <path d="M3 7.75h14M3 12.25h14M8 7.75V17"/>
  </Icon>);
export const MailIcon = (p) => (<Icon {...p}>
    <rect x="2.75" y="4.5" width="14.5" height="11" rx="2"/>
    <path d="m3.5 5.5 6.5 5 6.5-5"/>
  </Icon>);
export const LockIcon = (p) => (<Icon {...p}>
    <rect x="4" y="8.75" width="12" height="8.5" rx="2"/>
    <path d="M6.75 8.75V6.5a3.25 3.25 0 0 1 6.5 0v2.25"/>
  </Icon>);
export const HomeIcon = (p) => (<Icon {...p}>
    <path d="M2.75 9 10 3l7.25 6"/>
    <path d="M4.75 7.6v8.15a1 1 0 0 0 1 1h2.75v-4a1.5 1.5 0 0 1 3 0v4h2.75a1 1 0 0 0 1-1V7.6"/>
  </Icon>);
export const ChevronDownIcon = (p) => (<Icon {...p}>
    <path d="m5.5 8 4.5 4.5L14.5 8"/>
  </Icon>);
export const HelpIcon = (p) => (<Icon {...p}>
    <circle cx="10" cy="10" r="7.25"/>
    <path d="M7.9 7.9a2.15 2.15 0 0 1 4.2.6c0 1.45-2.1 1.9-2.1 3.1"/>
    <path d="M10 14.25h.01" strokeWidth="2.2"/>
  </Icon>);
export const ClockIcon = (p) => (<Icon {...p}>
    <circle cx="10" cy="10" r="7.25"/>
    <path d="M10 6.25V10l2.5 1.75"/>
  </Icon>);
export const CheckCircleIcon = (p) => (<Icon {...p}>
    <circle cx="10" cy="10" r="7.25"/>
    <path d="m7 10.25 2 2 4-4.25"/>
  </Icon>);
export const AlertIcon = (p) => (<Icon {...p}>
    <path d="M10 3.5 17 16H3z"/>
    <path d="M10 8.5v3"/>
    <path d="M10 13.75h.01" strokeWidth="2.2"/>
  </Icon>);
export const WalletIcon = (p) => (<Icon {...p}>
    <path d="M15.5 6.5V5a1.25 1.25 0 0 0-1.25-1.25H4.5A1.75 1.75 0 0 0 2.75 5.5v9A1.75 1.75 0 0 0 4.5 16.25h11a1.25 1.25 0 0 0 1.25-1.25v-7.25a1.25 1.25 0 0 0-1.25-1.25H4.5"/>
    <path d="M13.5 11.25h.01" strokeWidth="2.2"/>
  </Icon>);
export const SendIcon = (p) => (<Icon {...p}>
    <path d="M16.75 3.25 8.5 11.5"/>
    <path d="m16.75 3.25-5 13.5-3.25-5.25-5.25-3.25z"/>
  </Icon>);
export const DraftIcon = (p) => (<Icon {...p}>
    <path d="M11.5 2.75H5.25A1.5 1.5 0 0 0 3.75 4.25v11.5a1.5 1.5 0 0 0 1.5 1.5h9.5a1.5 1.5 0 0 0 1.5-1.5V7.5z"/>
    <path d="M11.5 2.75V7.5h4.75M7 11h6M7 14h4"/>
  </Icon>);
export const UserIcon = (p) => (<Icon {...p}>
    <circle cx="10" cy="7" r="3.25"/>
    <path d="M3.75 16.75a6.25 6.25 0 0 1 12.5 0"/>
  </Icon>);
export const ChartIcon = (p) => (<Icon {...p}>
    <path d="M3.25 3.25v13.5h13.5"/>
    <path d="M6.5 13V9.75M10 13V6.5M13.5 13v-4.5"/>
  </Icon>);
/** A ring chart with one slice drawn out: your claim, split by category. */
export const PieIcon = (p) => (<Icon {...p}>
    <path d="M9 4a6.5 6.5 0 1 0 7 7H9z"/>
    <path d="M11.5 2.75a6 6 0 0 1 5.75 5.75H11.5z"/>
  </Icon>);
export const BellIcon = (p) => (<Icon {...p}>
    <path d="M10 2.75a4.75 4.75 0 0 0-4.75 4.75v2.6c0 .6-.2 1.18-.58 1.64L3.5 13.25h13l-1.17-1.51a2.6 2.6 0 0 1-.58-1.64V7.5A4.75 4.75 0 0 0 10 2.75z"/>
    <path d="M8.1 16a2 2 0 0 0 3.8 0"/>
  </Icon>);
