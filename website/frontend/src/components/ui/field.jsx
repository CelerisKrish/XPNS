const control = "block w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-foreground shadow-card transition-[border-color,box-shadow] duration-150 placeholder:text-subtle hover:border-[#c2cdcd] focus:border-[#7fa9c9] focus:outline-none focus:ring-[3px] focus:ring-[#00bfff]/15 disabled:bg-sunken disabled:text-muted";
export function Field({ label, hint, error, children, className = "" }) {
    return (<label className={`block ${className}`}>
      <span className="mb-1.5 block text-[13px] font-medium text-muted">{label}</span>
      {children}
      {error ? (<span className="mt-1.5 block text-xs text-danger">{error}</span>) : hint ? (<span className="mt-1.5 block text-xs text-muted">{hint}</span>) : null}
    </label>);
}
export function Input(props) {
    return <input {...props} className={`${control} h-10 ${props.className ?? ""}`}/>;
}
export function Select(props) {
    return <select {...props} className={`${control} h-10 pr-8 ${props.className ?? ""}`}/>;
}
export function Textarea(props) {
    return <textarea {...props} className={`${control} py-2 ${props.className ?? ""}`}/>;
}
