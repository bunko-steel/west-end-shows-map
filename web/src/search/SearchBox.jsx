import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { describeShows } from "../filter/showTypes";
import { searchPlaces } from "./places";
import "./search.css";

const KIND_LABELS = {
  show: "Show",
  theatre: "Theatre",
  station: "Tube station",
};

// The same shapes the map uses, plus a star for shows.
function KindIcon({ kind }) {
  return (
    <svg className={`place-icon is-${kind}`} viewBox="-8 -8 16 16">
      {kind === "theatre" && <rect x="-5" y="-5" width="10" height="10" />}
      {kind === "station" && <circle r="4.6" />}
      {kind === "show" && (
        <path d="M0-7 1.8-2.4 6.7-2.2 2.9.9 4.1 5.7 0 3-4.1 5.7-2.9.9-6.7-2.2-1.8-2.4Z" />
      )}
    </svg>
  );
}

/** Numbers and symbols file under "#", as in a printed index. */
function getLetter(show) {
  const letter = show.name.core[0].toUpperCase();
  return /\p{L}/u.test(letter) ? letter : "#";
}

function describeCount(count) {
  if (count === 0) return "No matches";
  return count === 1 ? "1 match" : `${count} matches`;
}

/**
 * One search field over one list: every current show from A to Z, or the
 * matches once something is typed. Focus stays in the field while the arrow
 * keys move through the list, the usual pattern for screen readers (a combobox).
 *
 * What is typed stays in here, so typing never re-renders the map.
 *
 * @param {object[]} shows - from getShowPlaces(), A to Z
 * @param {string|null} showType - the one type listed there, if filtered
 * @param {object[]} places - everything that can be found
 * @param {boolean} hasStations - false until the tube data has loaded
 * @param {(place: object) => void} onChoose
 */
function SearchBox({ shows, showType, places, hasStations, onChoose }) {
  const [text, setText] = useState("");
  // Which row the arrow keys are on. -1 when none is.
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const id = useId();

  const isSearching = text.trim() !== "";
  const rows = useMemo(
    () => (isSearching ? searchPlaces(places, text) : shows),
    [isSearching, places, shows, text]
  );
  const listName = `${describeShows(showType)}, A to Z`;
  const getRowId = (index) => `${id}-row-${index}`;

  const changeText = (next) => {
    setText(next);
    // Enter then opens the best match, without needing an arrow key first.
    setActiveIndex(next.trim() === "" ? -1 : 0);
    listRef.current.scrollTop = 0;
  };

  useLayoutEffect(() => {
    listRef.current
      .querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const clear = () => {
    changeText("");
    inputRef.current.focus();
  };

  const handleKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return; // still choosing a character
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault(); // the text cursor would jump to an end
      if (rows.length === 0) return;
      const step = key === "ArrowDown" ? 1 : -1;
      const from = activeIndex === -1 && step === -1 ? 0 : activeIndex;
      setActiveIndex((from + step + rows.length) % rows.length);
    } else if (key === "Enter") {
      event.preventDefault();
      if (rows[activeIndex]) onChoose(rows[activeIndex]);
    } else if (key === "Escape" && text !== "") {
      event.stopPropagation(); // the first Escape clears, the next one closes
      clear();
    }
  };

  return (
    <div
      className={`search ${isSearching ? "is-searching" : ""}`}
      role="search"
    >
      <label className="search-label" htmlFor={`${id}-input`}>
        Find a show, theatre or tube station
      </label>
      <div className="search-field">
        <svg className="search-glass" viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m12.8 12.8 4.4 4.4" />
        </svg>
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          placeholder="Show, theatre or station"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            rows[activeIndex] ? getRowId(activeIndex) : undefined
          }
          value={text}
          onChange={(event) => changeText(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {text !== "" && (
          <button
            type="button"
            className="search-clear"
            onClick={clear}
            aria-label="Clear search"
          >
            <svg viewBox="-8 -8 16 16" aria-hidden="true">
              <path d="M-4.5-4.5 4.5 4.5M4.5-4.5-4.5 4.5" />
            </svg>
          </button>
        )}
      </div>

      <p className="search-summary" role="status">
        {isSearching
          ? describeCount(rows.length)
          : `${shows.length} ${listName}`}
      </p>

      <div ref={listRef} className="search-results" tabIndex={-1}>
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={isSearching ? "Matches" : listName}
        >
          {rows.map((place, i) => {
            const letter = isSearching ? null : getLetter(place);
            const isNewLetter =
              letter && (i === 0 || getLetter(rows[i - 1]) !== letter);
            return (
              <li
                key={place.key}
                id={getRowId(i)}
                className="place"
                role="option"
                aria-selected={i === activeIndex}
                onClick={() => onChoose(place)}
              >
                <span className="place-mark" aria-hidden="true">
                  {isSearching ? <KindIcon kind={place.kind} /> : null}
                  {isNewLetter ? letter : null}
                </span>
                <span className="place-title">{place.title}</span>
                {isSearching && (
                  <span className="place-kind">{KIND_LABELS[place.kind]}</span>
                )}
                <span className="place-detail">
                  {place.matchedAlias
                    ? `Matches “${place.matchedAlias}”`
                    : place.detail}
                </span>
              </li>
            );
          })}
        </ul>
        {rows.length === 0 && (
          <p className="search-empty">
            Nothing here is called “{text.trim()}”. Try the name of a show
            that’s on now, a West End theatre or a tube station in central
            London.
            {!hasStations && " Tube stations haven’t loaded yet."}
          </p>
        )}
      </div>
    </div>
  );
}

export default SearchBox;
