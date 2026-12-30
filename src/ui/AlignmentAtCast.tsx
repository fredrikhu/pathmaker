import type { SpellDef } from '../content/model';
import { alignmentAtCast } from '../engine/spell-alignment';
import type { Alignment, CastingBlock } from '../engine/types';

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** For a spell whose alignment is settled when it is cast, shown under the spell: the limits the
 *  caster's alignment puts on it, and what a summon spell can bring. The limits are always in view; the
 *  creatures fold away, since a high-level spell has close to a hundred. */
export function AlignmentAtCast({ sp, block, alignment, inBonusSlot, indent = 0 }: {
  sp: SpellDef;
  block: CastingBlock;
  alignment: Alignment | null;
  inBonusSlot?: boolean;
  indent?: number;
}) {
  const choices = alignmentAtCast(sp, block, alignment, inBonusSlot);
  if (!choices || (!choices.limits.length && !choices.lists.length)) return null;
  return (
    <div style={{ paddingLeft: indent, marginTop: 3, fontSize: 11, lineHeight: 1.5, color: 'var(--color-neutral-400)' }}>
      {choices.limits.map((l) => (
        <div key={l}><span className="warn-tag" style={{ whiteSpace: 'normal' }}>⚠ {l}</span></div>
      ))}
      {choices.lists.length > 0 && (
        <details style={{ marginTop: 3 }}>
          <summary style={{ cursor: 'pointer' }}>What you can summon</summary>
          {choices.lists.map((l) => (
            <div key={l.level} style={{ marginTop: 5 }}>
              <span className="micro">{l.count} from the {ORDINAL[l.level]}-level list</span>
              <div>
                {l.creatures.map((c, i) => (
                  <span key={c.name}>
                    {i > 0 && ', '}
                    {c.barred
                      ? <span style={{ color: 'var(--warn)' }}><s>{c.name}</s> ({c.barred})</span>
                      : <>{c.name}{c.yours && '*'}</>}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {choices.yours && <div className="text-muted" style={{ marginTop: 5 }}>* {choices.yours}</div>}
        </details>
      )}
    </div>
  );
}
