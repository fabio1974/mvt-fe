import { Bike, Car, ChevronRight, Store, UtensilsCrossed } from "lucide-react";
import {
  APPS,
  ROLE_IN_APP,
  SIGNUP_CHOICES,
  signupChoiceKey,
  type AppId,
  type SignupChoice,
} from "../../config/apps";
import "./SignupChoiceCards.css";

const ICONS = { car: Car, bike: Bike, food: UtensilsCrossed, store: Store } as const;

interface Props {
  /** Tocar no cartão já avança: sem botão "Continuar". */
  onSelect: (choice: SignupChoice) => void;
  /** Restringe a um app (cadastro vindo de um link de app). Sem isso, os quatro caminhos. */
  app?: AppId;
  /** Aviso discreto embaixo dos cartões. */
  note?: string;
}

/**
 * "Como você vai usar o Zapi10?": os caminhos de cadastro em cartões grandes, todos da mesma
 * altura, cada um com ícone, título de uma linha e o nome do app. Mesmo desenho e mesmas palavras
 * dos apps. Usado no cadastro com formulário e no cadastro com Google.
 */
export default function SignupChoiceCards({ onSelect, app, note }: Props) {
  const choices = SIGNUP_CHOICES.filter((c) => !app || c.app === app);
  return (
    <div className="signup-choices">
      <div className="signup-choices-list">
        {choices.map((c) => {
          const copy = ROLE_IN_APP[c.app][c.role]!;
          const Icon = ICONS[c.icon];
          return (
            <button
              key={signupChoiceKey(c.app, c.role)}
              type="button"
              className={`signup-choice signup-choice-${c.app}`}
              data-testid={`choice-${signupChoiceKey(c.app, c.role)}`}
              onClick={() => onSelect(c)}
            >
              <span className="signup-choice-icon" aria-hidden="true">
                <Icon size={26} />
              </span>
              <span className="signup-choice-copy">
                <span className="signup-choice-title">{copy.title}</span>
                <span className="signup-choice-text">{copy.text}</span>
                <span className="signup-choice-app">App {APPS[c.app].name}</span>
              </span>
              <ChevronRight size={20} className="signup-choice-arrow" aria-hidden="true" />
            </button>
          );
        })}
      </div>
      {note && (
        <p className="signup-choices-note" data-testid="invite-only-notice">
          {note}
        </p>
      )}
    </div>
  );
}
