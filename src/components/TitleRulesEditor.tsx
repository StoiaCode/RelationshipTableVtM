import { ActionForm } from "@/components/ActionForm";
import { adminSaveTitles } from "@/app/actions";
import { DEFAULT_SCOPE, MAX_TITLE_LENGTH, TONE_RULES } from "@/lib/titleRules";
import { TITLE_MINIMUM } from "@/lib/stats";

type Props = {
  /** may edit the defaults (admins of everything) */
  canEditDefaults: boolean;
  /** sects whose own titles this admin may set */
  sects: { id: string; name: string }[];
  types: { id: string; name: string; archived: boolean }[];
  rules: { scope: string; rule: string; title: string }[];
};

/** The names of the monthly titles: defaults for every sect, and each sect's own. */
export function TitleRulesEditor({ canEditDefaults, sects, types, rules }: Props) {
  const title = new Map(rules.map((r) => [`${r.scope}|${r.rule}`, r.title]));
  const has = (rule: string) => rules.some((r) => r.rule === rule && r.title);
  const rows = [
    ...TONE_RULES.map((r) => ({ rule: r.rule, label: r.label })),
    ...types.flatMap((t) =>
      [
        { rule: `got:${t.id}`, label: `Got “${t.name}” most often` },
        { rule: `gave:${t.id}`, label: `Gave “${t.name}” most often` },
      ].filter((r) => !t.archived || has(r.rule)),
    ),
  ];
  // a new month remounts the form with the saved values
  const formKey = rules.map((r) => `${r.scope}|${r.rule}|${r.title}`).join("\n");

  return (
    <ActionForm key={formKey} action={adminSaveTitles} className="stack">
      <div className="table-scroll">
        <table className="plain title-rules">
          <thead>
            <tr>
              <th>Who wins it</th>
              <th>Default</th>
              {sects.map((s) => (
                <th key={s.id}>{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const def = title.get(`${DEFAULT_SCOPE}|${r.rule}`) ?? "";
              return (
                <tr key={r.rule}>
                  <td className="small">{r.label}</td>
                  <td>
                    {canEditDefaults ? (
                      <input name={`t|${DEFAULT_SCOPE}|${r.rule}`} defaultValue={def} placeholder="off" maxLength={MAX_TITLE_LENGTH} />
                    ) : (
                      <span className={def ? undefined : "muted"}>{def || "off"}</span>
                    )}
                  </td>
                  {sects.map((s) => {
                    const own = title.get(`${s.id}|${r.rule}`);
                    return (
                      <td key={s.id}>
                        <input
                          name={`t|${s.id}|${r.rule}`}
                          defaultValue={own === undefined ? "" : own || "-"}
                          placeholder={def || "off"}
                          maxLength={MAX_TITLE_LENGTH}
                          aria-label={`${s.name}: ${r.label}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        A title goes to whoever has the highest count in a sect&apos;s own table, if it is at least {TITLE_MINIMUM}. Two characters on
        the same count share it; with three or more, nobody gets it. Cross-sect opinions don&apos;t count.
        {canEditDefaults ? " An empty default is off. " : " "}
        In a sect&apos;s column, leave a field empty to use the default, or type - to switch that title off for the sect.
      </p>
      <div>
        <button className="primary" type="submit">
          Save titles
        </button>
      </div>
    </ActionForm>
  );
}
