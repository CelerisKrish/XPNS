import { Select } from "@/components/ui/field";
import { CATEGORY_GROUPS } from "@/lib/format";
import type { Category } from "@/lib/types";

export function CategorySelect({
  value,
  onChange,
  id,
}: {
  value: Category | "";
  onChange: (value: Category) => void;
  id?: string;
}) {
  return (
    <Select id={id} required value={value} onChange={(e) => { onChange(e.target.value as Category); }}>
      <option value="" disabled>
        Choose a category
      </option>
      {CATEGORY_GROUPS.map((group) => (
        <optgroup key={group.group} label={group.group}>
          {group.items.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
