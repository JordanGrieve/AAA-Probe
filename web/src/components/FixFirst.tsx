// The "What to fix first" tab: one card per fix group, in the engine's order (level A first,
// then the change that clears most). Each card: the text as it is now and with the fix, as small
// samples (canvas pictures, since the "now" colours fail on purpose); the change in words with
// its level; the texts it touches and how many failures it clears; the CSS to copy; and links to
// the findings it holds. The full samples, with their colours and ratios written out, open
// under "Colours and ratios". A group with no single fix says so, and why.
import { groupClears, groupViews, type GroupView } from "@/lib/derive";
import { criterionLabel, plural, ruleHelpLinkText } from "@/lib/words";
import { CopyButton } from "./CopyButton";
import { Swatch } from "./Swatch";

export function FixFirstView({ groups, problem }: { groups: GroupView[]; problem: string | null }) {
  return (
    <>
      <h2 id="fix-first-heading" tabIndex={-1}>
        What to fix first
      </h2>
      {problem !== null ? (
        <p className="problem">These fixes can&rsquo;t be shown: {problem}</p>
      ) : groups.length === 0 ? (
        <p>
          Nothing failed, so there is nothing to fix first. Needs a human and Not tested still list what a person should
          look at.
        </p>
      ) : (
        <>
          <p className="section-lead">
            {plural(groups.length, "fix", "fixes")}, level A first, then the most failures each clears. Every colour was
            measured again in the page before it&rsquo;s shown.
          </p>
          <ol className="fix-groups">
            {groups.map((group) => (
              <li key={group.id} className="fix-group card" data-group-id={group.id}>
                <GroupCard group={group} />
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

/** The groups for the tab, or why they can't be shown (a group pointing at a finding the report lacks). */
export function fixGroupsOf(report: Parameters<typeof groupViews>[0]): { groups: GroupView[]; problem: string | null } {
  try {
    return { groups: groupViews(report), problem: null };
  } catch (error) {
    return { groups: [], problem: error instanceof Error ? error.message : String(error) };
  }
}

function GroupCard({ group }: { group: GroupView }) {
  return (
    <>
      <div className="fix-group-samples">
        {group.kind === "contrast" ? (
          <SampleTiles group={group} />
        ) : (
          <span className="rule-tile" aria-hidden="true">
            {group.level ?? "?"}
          </span>
        )}
      </div>
      <div className="fix-group-body">
        <h3>
          <span className="fix-headline">{group.headline}</span>{" "}
          <span className="level-box">
            <span className="visually-hidden">Level </span>
            {group.level ?? "not given"}
          </span>
        </h3>
        <p className="fix-meta">
          {group.affected} · {groupClears(group) ? "clears" : "holds"} {plural(group.count, "failure", "failures")} ·
          WCAG {group.criteria.map(criterionLabel).join(" and ")}
        </p>
        {group.kind === "contrast" ? <ContrastGroup group={group} /> : <RuleGroup group={group} />}
        <Members group={group} />
      </div>
    </>
  );
}

/** Now, then the first fix, as small "Aa" tiles on the first background: pictures, named for screen readers. */
function SampleTiles({ group }: { group: Extract<GroupView, { kind: "contrast" }> }) {
  const now = group.now[0];
  const after = group.fixes[0]?.swatches[0];
  if (now === undefined) return null;
  return (
    <>
      <span data-role="now-tile">
        <Swatch {...now} size="small" />
      </span>
      {after !== undefined && (
        <>
          <span className="fix-card-arrow" aria-hidden="true">
            →
          </span>
          <span data-role="fix-tile">
            <Swatch {...after} size="small" />
          </span>
        </>
      )}
    </>
  );
}

function ContrastGroup({ group }: { group: Extract<GroupView, { kind: "contrast" }> }) {
  return (
    <>
      {group.fixes.map((fix) => (
        <p key={fix.level} className="css-line group-fix" data-level={fix.level}>
          <code>{fix.css}</code>{" "}
          <CopyButton text={fix.css} label="Copy CSS" context={`${fix.level} colour for ${group.ink}`} />
        </p>
      ))}
      {group.unavailable.map((gap) => (
        <p key={gap.levels} className="unavailable">
          No shared {gap.levels} colour. {gap.reason}
        </p>
      ))}
      <details className="fix-more">
        <summary>Colours and ratios</summary>
        {/* One row per background: the text as it is now, then each fix on the same background. */}
        <div className="swatch-compare">
          {group.now.map((now, index) => (
            <div key={now.ground} className="swatch-pair">
              <span data-role="now">
                <Swatch {...now} />
              </span>
              {group.fixes.map((fix) => {
                const after = fix.swatches[index];
                return after === undefined ? null : (
                  <span key={fix.level} className="swatch-after" data-role="fix" data-level={fix.level}>
                    <span className="swatch-arrow" aria-hidden="true">
                      →
                    </span>
                    <Swatch {...after} />
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        {group.fixes.map((fix) => (
          <p key={fix.level} className="fix-verified">
            {fix.level}: {fix.verified}
          </p>
        ))}
      </details>
    </>
  );
}

function RuleGroup({ group }: { group: Extract<GroupView, { kind: "rule" }> }) {
  return (
    <p>
      {group.probe === "axe"
        ? "This is axe-core’s description of the rule: guidance, not a fix WCAG Checker computed."
        : "This is what WCAG Checker measured, not a fix it computed: the page linked explains what the criterion asks."}
      {group.helpUrl !== null && (
        <>
          {" "}
          <a href={group.helpUrl}>{ruleHelpLinkText(group.probe, group.rule)}</a>
        </>
      )}
    </p>
  );
}

/** The findings the group holds: one link straight to it, or a list of links under "See the N". */
function Members({ group }: { group: GroupView }) {
  const [noun, nouns] = group.kind === "contrast" ? ["piece of text", "pieces of text"] : ["element", "elements"];
  const only = group.members.length === 1 ? group.members[0] : undefined;
  if (only !== undefined) {
    return (
      <p className="fix-links">
        <a href={`#${only.anchor}`} className="button button-small">
          See it<span className="visually-hidden">: {only.element}</span>
        </a>
      </p>
    );
  }
  return (
    <details className="members">
      <summary>
        See the {group.members.length}
        <span className="visually-hidden"> {nouns}</span>
      </summary>
      <p className="members-lead">Which {plural(group.members.length, noun, nouns)}: each opens its finding.</p>
      <ul>
        {group.members.map((m, i) => (
          <li key={`${m.selector}-${i}`}>
            <a href={`#${m.anchor}`}>{m.element}</a> <code className="selector">{m.selector}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}
