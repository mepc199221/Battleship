import { use_install_prompt } from '../hooks/use_install_prompt';

/** Botón «Instalar aplicación»: solo aparece cuando se puede instalar; en iOS explica cómo hacerlo. */
export default function InstallButton({ className = '' }: { className?: string }) {
  const { can_install, install, installed, ios } = use_install_prompt();
  if (installed) return null;

  if (can_install) {
    return (
      <button type="button" data-testid="install-button" className={`btn ${className}`.trim()} onClick={() => void install()}>
        ⬇ Instalar aplicación
      </button>
    );
  }
  if (ios) {
    return (
      <p data-testid="install-ios-hint" className={`text-xs text-radar-400 ${className}`.trim()}>
        Para instalarla: Compartir → Añadir a pantalla de inicio
      </p>
    );
  }
  return null;
}
