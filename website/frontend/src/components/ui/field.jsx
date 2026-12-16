const control = "block w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-foreground shadow-card transition-[border-color,box-shadow] duration-200 placeholder:text-subtle hover:border-line-strong focus:border-brand-blue/60 focus:outline-none focus:ring-4 focus:ring-brand-blue/12 disabled:bg-sunken disabled:text-muted";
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
