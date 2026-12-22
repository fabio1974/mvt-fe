import React, { useEffect, useMemo, useRef, useState } from "react";
import { FiX } from "react-icons/fi";
import type { StoreFilterOption } from "../../services/storePanelTypes";
import { normalizeText } from "./storePanelUtils";

interface StoreTypeaheadProps {
  id: string;
  label: string;
  options: StoreFilterOption[];
  /** Valor escolhido (value da opção) — ou o texto digitado, quando allowFreeText. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /**
   * false (padrão, filtros): só vale o que for escolhido na lista.
   * true (campo de cadastro, ex.: bairro da parada): a lista é sugestão e o texto digitado vale.
   */
  allowFreeText?: boolean;
  emptyHint?: string;
}

const MAX_VISIBLE = 8;

/** Campo com sugestões desde a 1ª letra, sem acento/caixa. */
const StoreTypeahead: React.FC<StoreTypeaheadProps> = ({
  id,
  label,
  options,
  value,
  onChange,
  placeholder,
  allowFreeText = false,
  emptyHint = "Nada encontrado",
}) => {
  const selectedLabel = useMemo(
    () => (allowFreeText ? value : options.find((o) => o.value === value)?.label ?? ""),
    [allowFreeText, options, value],
  );
  const [text, setText] = useState(selectedLabel);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Valor mudou por fora (ex.: "Limpar filtros", bairro preenchido pelo endereço).
  useEffect(() => {
    setText(selectedLabel);
  }, [selectedLabel]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const visible = useMemo(() => {
    const q = normalizeText(text);
    const typedIsSelection = !allowFreeText && text === selectedLabel && selectedLabel !== "";
    const list = q && !typedIsSelection ? options.filter((o) => normalizeText(o.label).includes(q)) : options;
    return list.slice(0, MAX_VISIBLE);
  }, [text, options, allowFreeText, selectedLabel]);

  const pick = (opt: StoreFilterOption) => {
    setText(opt.label);
    onChange(allowFreeText ? opt.label : opt.value);
    setOpen(false);
  };

  const handleInput = (next: string) => {
    setText(next);
    setOpen(true);
    if (allowFreeText) onChange(next);
    else if (value && next !== selectedLabel) onChange(""); // editou: a escolha anterior deixa de valer
  };

  const handleBlur = () => {
    if (allowFreeText) return;
    // Texto que bate exatamente com uma opção vale como escolha; senão volta ao escolhido.
    const exact = options.find((o) => normalizeText(o.label) === normalizeText(text));
    if (exact && text.trim() !== "") {
      if (exact.value !== value) onChange(exact.value);
      setText(exact.label);
    } else {
      setText(selectedLabel);
    }
  };

  const clear = () => {
    setText("");
    onChange("");
    setOpen(false);
  };

  const listId = `${id}-list`;
  const showList = open && (visible.length > 0 || (!allowFreeText && text.trim() !== ""));

  return (
    <div className="sp-field sp-typeahead" ref={wrapperRef}>
      <label htmlFor={id}>{label}</label>
      <div className="sp-typeahead-box">
        <input
          id={id}
          type="text"
          className="sp-input"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          onChange={(e) => handleInput(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "Enter" && open && visible.length > 0 && !allowFreeText) {
              e.preventDefault();
              pick(visible[0]);
            }
          }}
        />
        {text !== "" && (
          <button type="button" className="sp-typeahead-clear" onClick={clear} aria-label={`Limpar ${label}`}>
            <FiX aria-hidden />
          </button>
        )}
      </div>
      {showList && (
        <ul className="sp-typeahead-list" id={listId} role="listbox">
          {visible.map((opt) => (
            <li key={opt.value} role="option" aria-selected={opt.value === value}>
              {/* onMouseDown: escolhe antes do blur do campo */}
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(opt); }}>
                {opt.label}
              </button>
            </li>
          ))}
          {visible.length === 0 && <li className="sp-typeahead-empty">{emptyHint}</li>}
        </ul>
      )}
    </div>
  );
};

export default StoreTypeahead;
