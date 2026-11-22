import type { AnswerStatus, HealthProfile } from "../types";
import { Field, Segmented } from "./ui";

type Key = "conditions" | "medications" | "allergies";
const COPY: Record<Key, { label: string; ask: string; placeholder: string }> = {
  conditions: { label: "health conditions", ask: "anything you'd like your companion to know about?", placeholder: "in your own words" },
  medications: { label: "medications", ask: "anything you take regularly?", placeholder: "in your own words" },
  allergies: { label: "allergies", ask: "any allergies or sensitivities?", placeholder: "in your own words" },
};
const OPTIONS: { value: AnswerStatus; label: string }[] = [{ value: "unanswered", label: "skip" }, { value: "none", label: "none" }, { value: "reported", label: "yes" }];

/** Three-way answers: "skip" (never answered) is stored differently from an explicit "none". */
export default function HealthFields({ value, onChange }: { value: HealthProfile; onChange: (v: HealthProfile) => void }) {
  return (
    <div className="space-y-6">
      {(Object.keys(COPY) as Key[]).map((k) => {
        const status = value[`${k}_status` as const], text = value[`${k}_text` as const];
        return (
          <fieldset key={k}>
            <legend className="mb-2 text-[15px] font-medium">{COPY[k].label}<span className="block text-sm font-normal text-ink-soft">{COPY[k].ask}</span></legend>
            <Segmented label={COPY[k].label} value={status} options={OPTIONS} onChange={(s) => onChange({ ...value, [`${k}_status`]: s, [`${k}_text`]: s === "reported" ? text : null })} />
            {status === "reported" && <div className="mt-3"><Field label={`${COPY[k].label} details`}>{(id) => <textarea id={id} rows={2} maxLength={1000} className="field !py-3" placeholder={COPY[k].placeholder} value={text ?? ""} onChange={(e) => onChange({ ...value, [`${k}_text`]: e.target.value || null })} />}</Field></div>}
          </fieldset>
        );
      })}
    </div>
  );
}
