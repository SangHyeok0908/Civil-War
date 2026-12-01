import { useEffect, useId, useRef, useState } from "react";
import { MemberAvatar } from "../../components/MemberAvatar";
import type { PublicMember } from "../../types";
import { matchMembers } from "./member-search";

/** Finds one member by name. Shows the chosen member as a removable chip. */
export function MemberSearch({
  members,
  value,
  onChange,
  disabled = false,
}: {
  members: PublicMember[];
  value: string;
  onChange: (memberId: string) => void;
  disabled?: boolean;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = members.find((m) => m.id === value);
  const found = matchMembers(members, query);
  useEffect(() => {
    if (selected || !refocus.current) return;
    refocus.current = false;
    input.current?.focus();
  }, [selected]);
  const choose = (member: PublicMember) => {
    setQuery("");
    setOpen(false);
    onChange(member.id);
  };
  if (selected)
    return (
      <div className="member-search">
        <span className="member-chip">
          <MemberAvatar member={selected} decorative />
          <strong>{selected.displayName}</strong>
          <button
            type="button"
            className="chip-clear"
            aria-label="참가자 조건 해제"
            onClick={() => {
              refocus.current = true;
              onChange("");
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        </span>
        <span className="subtle" role="status">
          참가 경기만 표시 중
        </span>
      </div>
    );
  return (
    <div
      className="member-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="search-field">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={input}
          role="combobox"
          aria-label="참가자"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && found[active] ? `${listId}-${active}` : undefined
          }
          placeholder="참가자 이름으로 검색"
          autoComplete="off"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) return setOpen(true);
              if (!found.length) return;
              const move = e.key === "ArrowDown" ? 1 : -1;
              setActive((active + move + found.length) % found.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && found[active]) choose(found[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label="참가자 후보">
          {found.map((member, index) => (
            <li
              key={member.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // Keep the input focused so the list does not close before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(member)}
              ref={(node) => {
                if (index === active)
                  node?.scrollIntoView({ block: "nearest" });
              }}
            >
              <MemberAvatar member={member} decorative />
              {member.displayName}
            </li>
          ))}
          {!found.length && (
            <li className="no-match" role="presentation">
              일치하는 참가자가 없습니다
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
