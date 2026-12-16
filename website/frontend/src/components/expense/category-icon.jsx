/*
 * One drawn icon for every bill category, on the same 20-unit grid and 1.6 stroke as the rest of
 * XPNS's icons, set on a soft tile tinted by the category's group. Used wherever a bill is listed.
 */
const PATHS = {
    hotel: (<>
      <path d="M2.75 15.75V4.75M2.75 12.25h14.5v3.5"/>
      <path d="M17.25 12.25V10a2.25 2.25 0 0 0-2.25-2.25H9v4.5"/>
      <circle cx="5.9" cy="9.6" r="1.45"/>
    </>),
    travel_meals: (<>
      <path d="M5.75 2.75v4a2 2 0 0 0 4 0v-4M7.75 2.75v14.5"/>
      <path d="M14.5 17.25V2.75c-1.7 1.1-2.5 3.3-2.5 6.2v2.8h2.5"/>
    </>),
    travel_domestic: (<>
      <path d="M3.5 13.25v-2.9l1.55-3.7A1.75 1.75 0 0 1 6.66 5.6h6.68a1.75 1.75 0 0 1 1.61 1.05l1.55 3.7v2.9a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/>
      <path d="M3.5 10.35h13M5.75 14.25v1.75M14.25 14.25v1.75M6.4 12.1h.01M13.6 12.1h.01"/>
    </>),
    travel_international: (<>
      <circle cx="10" cy="10" r="7.25"/>
      <path d="M2.75 10h14.5M10 2.75c1.9 2 2.9 4.4 2.9 7.25S11.9 15.25 10 17.25C8.1 15.25 7.1 12.85 7.1 10S8.1 4.75 10 2.75z"/>
    </>),
    work_allowance: (<>
      <path d="M14.25 6.75V5.5a1 1 0 0 0-1-1H4.75a1.75 1.75 0 0 0 0 3.5"/>
      <path d="M3 6.25v8.5c0 .97.78 1.75 1.75 1.75h10.5a1 1 0 0 0 1-1v-6.75a1 1 0 0 0-1-1H4.75"/>
      <path d="M13.25 11.75h.01"/>
    </>),
    airfare: (<>
      <path transform="rotate(45 10 10)" d="M10 2.4c.85 0 1.35.95 1.35 2.15v3.7l5.4 3.2v1.65l-5.4-1.55v3.15l1.7 1.25v1.35L10 16.7l-3.05.6v-1.35l1.7-1.25v-3.15l-5.4 1.55v-1.65l5.4-3.2v-3.7c0-1.2.5-2.15 1.35-2.15z"/>
    </>),
    food_on_job: (<>
      <path d="M3.75 8h10.5v4.25a4 4 0 0 1-4 4h-2.5a4 4 0 0 1-4-4z"/>
      <path d="M14.25 9.25h.75a2 2 0 0 1 0 4h-.9M7 2.75v2.5M10.5 2.75v2.5"/>
    </>),
    client_staff_meetings: (<>
      <circle cx="7.25" cy="7" r="2.6"/>
      <path d="M2.75 16.5a4.5 4.5 0 0 1 9 0"/>
      <circle cx="13.9" cy="7.6" r="2.15"/>
      <path d="M13.2 12.1a3.9 3.9 0 0 1 4.05 4.4"/>
    </>),
    internet_phone: (<>
      <rect x="5.75" y="2.75" width="8.5" height="14.5" rx="1.9"/>
      <path d="M8.9 14.4h2.2"/>
    </>),
    office_supplies: (<>
      <path d="m15.6 9.4-5.85 5.85a3.3 3.3 0 0 1-4.67-4.67l6.2-6.2a2.2 2.2 0 0 1 3.11 3.11l-6.2 6.2a1.1 1.1 0 0 1-1.56-1.56l5.6-5.6"/>
    </>),
    office_equipment: (<>
      <rect x="4" y="4" width="12" height="8.75" rx="1.25"/>
      <path d="M2.25 15.75h15.5"/>
    </>),
    rent: (<>
      <path d="M4.25 17.25V3.9a1.15 1.15 0 0 1 1.15-1.15h6.2a1.15 1.15 0 0 1 1.15 1.15v13.35"/>
      <path d="M12.75 8.25h2a1 1 0 0 1 1 1v8M2.75 17.25h14.5M7 6h3M7 9h3M7 12h3"/>
    </>),
    employee_welfare: (<>
      <path d="M10 16.6s-6.4-3.65-6.4-8.2A3.45 3.45 0 0 1 10 6.3a3.45 3.45 0 0 1 6.4 2.1c0 4.55-6.4 8.2-6.4 8.2z"/>
    </>),
    misc: (<>
      <path d="M3 3.75v5.2c0 .4.16.78.44 1.06l6.55 6.55a1.5 1.5 0 0 0 2.12 0l4.27-4.27a1.5 1.5 0 0 0 0-2.12L9.83 3.62A1.5 1.5 0 0 0 8.77 3.2H3.55"/>
      <path d="M6.6 6.6h.01"/>
    </>),
    advertising: (<>
      <path d="M3.25 8.4v3.2a1 1 0 0 0 1 1h2.1l6.4 3.6V3.8L6.35 7.4h-2.1a1 1 0 0 0-1 1z"/>
      <path d="m6.6 12.6.9 3.65M15.6 7.4a3.6 3.6 0 0 1 0 5.2"/>
    </>),
    business_promotion: (<>
      <path d="m2.75 14.5 4.6-4.6 3 3 6.15-6.15M12.6 6.75h4.15v4.15"/>
    </>),
    marketing_conference: (<>
      <rect x="2.75" y="3.25" width="14.5" height="9.5" rx="1.25"/>
      <path d="M10 12.75v4M7 17.25h6M6 9.6l2.25-2.25 2 2 3.25-3.25"/>
    </>),
};

/** Group colours, from the theme: warm for stays, Celeris cyan for travel, teal for meals, slate for office. */
const GROUP_COLOUR = { hotel: "var(--cat-warm)", travel_meals: "var(--cat-warm)", food_on_job: "var(--cat-teal)", client_staff_meetings: "var(--cat-teal)", travel_domestic: "var(--t-cyan)", travel_international: "var(--t-cyan)", work_allowance: "var(--t-cyan)", airfare: "var(--t-cyan)" };
export const categoryColour = (category) => GROUP_COLOUR[category] ?? "var(--cat-slate)";

export function CategoryGlyph({ category, size = 20, className = "", style }) {
    return (<svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>
      {PATHS[category] ?? PATHS.misc}
    </svg>);
}

/** The icon on its tinted tile: 40px in lists, smaller beside a label. */
export function CategoryTile({ category, size = 40 }) {
    const colour = categoryColour(category);
    return (<span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, color: colour, backgroundColor: `color-mix(in srgb, ${colour} 9%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${colour} 16%, transparent)` }}>
      <CategoryGlyph category={category} size={Math.round(size * 0.5)}/>
    </span>);
}
