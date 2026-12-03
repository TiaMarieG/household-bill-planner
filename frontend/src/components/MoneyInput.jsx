/** A text field with a "$" in front, for typing money. */
export default function MoneyInput({ value, onChange, className, ...props }) {
  return (
    <div className={className ? `input-prefix ${className}` : "input-prefix"}>
      <span aria-hidden="true">$</span>
      <input {...props} type="text" inputMode="decimal" value={value} onChange={onChange} />
    </div>
  );
}
