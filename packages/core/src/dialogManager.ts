import { Dialog, DialogOptions } from "./dialog";
import { VanillaDialogTabs } from "./vanillaDialogTabs";

export const DIALOG_EVENTS = {
  OPENED: 'dialog:opened',
  CLOSED: 'dialog:closed',
  MINIMIZED: 'dialog:minimized',
  RESTORED: 'dialog:restored',
  EXPANDED: 'dialog:expanded',
  CONTRACTED: 'dialog:contracted',
  FOCUSED: 'dialog:focused',
} as const;

export class DialogManager {
  public activeDialogs: Map<string, Dialog> = new Map();
  private currentMaxZIndex: number = 1000;
  private _focusChangeListener: ((dialogId: string | null) => void) | null = null;
  private _focusedDialogId: string | null = null;
  private _vanillaDialogTabs: VanillaDialogTabs | null = null;

  constructor() {
    this.setupGlobalEventListeners();
  }

  private setupGlobalEventListeners() {
    window.addEventListener('keydown', this.handleGlobalKeyDown);
  }

  private handleGlobalKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this._focusedDialogId) {
      event.preventDefault(); // Empêche le comportement par défaut du navigateur
      this.closeDialog(this._focusedDialogId);
    }
  };

  initVanillaTabs(containerElement?: HTMLElement, position?: 'top' | 'bottom' | 'left' | 'right') {
    this._vanillaDialogTabs = new VanillaDialogTabs(this, { containerElement, position });
    this.updateVanillaTabs();
  }

  private dispatchDialogEvent(eventName: string, dialogId: string, detail?: any) {
    const event = new CustomEvent(eventName, {
      detail: { dialogId, ...detail },
    });
    window.dispatchEvent(event);
  }

  createDialog(options: DialogOptions): Dialog {
    const newDialog = new Dialog(options);
    newDialog.render();
    this.dispatchDialogEvent(DIALOG_EVENTS.OPENED, newDialog.id, { title: options.title });
    return newDialog;
  }

  registerDialog(dialog: Dialog) {
    this.activeDialogs.set(dialog.id, dialog);
    this.bringToFront(dialog.id);
  }

  // Removed onDialogStateChange as it's replaced by more granular events

  toggleDialogMinimize(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (dialog) {
      if (dialog.isMinimized) {
        this.restoreDialog(dialogId);
      } else {
        this.minimizeDialog(dialogId);
      }
    }
  }

  minimizeDialog(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (!dialog || dialog.isMinimized) return;

    // Store the current visual state and expanded status before minimizing
    dialog._preMinimizePosition = {
      left: dialog.dialogElement!.style.left,
      top: dialog.dialogElement!.style.top,
      width: dialog.dialogElement!.style.width,
      height: dialog.dialogElement!.style.height,
    };
    dialog._wasExpandedBeforeMinimize = dialog.isExpanded;

    dialog.isMinimized = true;
    if (dialog.dialogElement && document.body.contains(dialog.dialogElement)) {
      document.body.removeChild(dialog.dialogElement);
    }
    this.dispatchDialogEvent(DIALOG_EVENTS.MINIMIZED, dialogId);
    this.updateVanillaTabs();
    this.reassignFocusAfterDialogAction(dialogId);
  }

  restoreDialog(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (!dialog || !dialog.isMinimized) return;

    dialog.isMinimized = false;
    if (dialog.dialogElement && !document.body.contains(dialog.dialogElement)) {
      document.body.appendChild(dialog.dialogElement);
    }

    // Use _preMinimizePosition to restore the dialog's visual state
    if (dialog._preMinimizePosition) {
      dialog.dialogElement!.style.left = dialog._preMinimizePosition.left;
      dialog.dialogElement!.style.top = dialog._preMinimizePosition.top;
      dialog.dialogElement!.style.width = dialog._preMinimizePosition.width;
      dialog.dialogElement!.style.height = dialog._preMinimizePosition.height;
      dialog.dialogElement!.style.transform = "none";

      // Restore the expanded state based on _wasExpandedBeforeMinimize
      if (dialog._wasExpandedBeforeMinimize) {
        dialog.dialogElement!.classList.add('fab-dialog--expanded');
        dialog.setExpandIcon(true); // Set to minimize icon
        dialog.isExpanded = true;
      } else {
        dialog.dialogElement!.classList.remove('fab-dialog--expanded');
        dialog.setExpandIcon(false); // Set to maximize icon
        dialog.isExpanded = false;
      }
    } else {
      // Fallback to center if no previous position (shouldn't happen if minimized correctly)
      const rect = dialog.dialogElement!.getBoundingClientRect();
      const initialWidth = Math.max(rect.width, 50);
      const initialHeight = Math.max(rect.height, 160);
      dialog.dialogElement!.style.width = `${initialWidth}px`;
      dialog.dialogElement!.style.height = `${initialHeight}px`;
      const initialLeft = (window.innerWidth - initialWidth) / 2;
      const initialTop = (window.innerHeight - initialHeight) / 2;
      dialog.dialogElement!.style.left = `${initialLeft}px`;
      dialog.dialogElement!.style.top = `${initialTop}px`;
      dialog.dialogElement!.style.transform = "none";
      dialog.dialogElement!.classList.remove('fab-dialog--expanded');
      dialog.setExpandIcon(false);
      dialog.isExpanded = false;
    }
    this.bringToFront(dialogId); // Restore also brings to front
    this.dispatchDialogEvent(DIALOG_EVENTS.RESTORED, dialogId);
    this.updateVanillaTabs();
  }

  toggleDialogExpand(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (!dialog || !dialog.dialogElement) return;

    if (dialog.isExpanded) {
      this.contractDialog(dialogId);
    } else {
      this.expandDialog(dialogId);
    }
  }

  expandDialog(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (!dialog || !dialog.dialogElement || dialog.isExpanded) return;

    if (dialog.isMinimized) {
      this.restoreDialog(dialogId); // Restore before expanding
    }

    dialog._previousPosition = {
      left: dialog.dialogElement.style.left,
      top: dialog.dialogElement.style.top,
      width: dialog.dialogElement.style.width,
      height: dialog.dialogElement.style.height,
    };
    dialog.dialogElement.style.left = '0';
    dialog.dialogElement.style.top = '0';
    dialog.dialogElement.style.width = '100vw';
    dialog.dialogElement.style.height = '100vh';
    dialog.dialogElement.style.transform = 'none';
    dialog.dialogElement.classList.add('fab-dialog--expanded');
    dialog.setExpandIcon(true); // Set to minimize icon
    dialog.isExpanded = true;
    this.dispatchDialogEvent(DIALOG_EVENTS.EXPANDED, dialogId);
    this.updateVanillaTabs();
  }

  contractDialog(dialogId: string) {
    const dialog = this.activeDialogs.get(dialogId);
    if (!dialog || !dialog.dialogElement || !dialog.isExpanded) return;

    if (dialog._previousPosition) {
      dialog.dialogElement.style.left = dialog._previousPosition.left;
      dialog.dialogElement.style.top = dialog._previousPosition.top;
      dialog.dialogElement.style.width = dialog._previousPosition.width;
      dialog.dialogElement.style.height = dialog._previousPosition.height;
    } else {
      // Fallback to center if no previous position
      const rect = dialog.dialogElement.getBoundingClientRect();
      const initialWidth = Math.max(rect.width, 50);
      const initialHeight = Math.max(rect.height, 160);
      dialog.dialogElement.style.width = `${initialWidth}px`;
      dialog.dialogElement.style.height = `${initialHeight}px`;
      const initialLeft = (window.innerWidth - initialWidth) / 2;
      const initialTop = (window.innerHeight - initialHeight) / 2;
      dialog.dialogElement.style.left = `${initialLeft}px`;
      dialog.dialogElement.style.top = `${initialTop}px`;
    }
    dialog.dialogElement.classList.remove('fab-dialog--expanded');
    dialog.setExpandIcon(false); // Set to maximize icon
    dialog.isExpanded = false;
    this.dispatchDialogEvent(DIALOG_EVENTS.CONTRACTED, dialogId);
    this.updateVanillaTabs();
  }

  closeDialog(dialogId: string) {
    const dialogToClose = this.activeDialogs.get(dialogId);
    if (dialogToClose) {
      dialogToClose.close(); // Dialog.close() will call unregisterDialog
    }
  }

  unregisterDialog(dialogId: string) {
    this.activeDialogs.delete(dialogId);
    this.dispatchDialogEvent(DIALOG_EVENTS.CLOSED, dialogId);
    this.reassignFocusAfterDialogAction(dialogId);
    this.updateVanillaTabs();
  }

  bringToFront(dialogId: string) {
    const dialogToFocus = this.activeDialogs.get(dialogId);
    if (!dialogToFocus) return;

    if (dialogToFocus.isMinimized) {
      this.restoreDialog(dialogId); // Use manager's restore method
      return;
    }

    if (dialogToFocus.dialogElement) {
      // Always increment the max z-index and assign it to the focused dialog
      this.currentMaxZIndex++;
      dialogToFocus.dialogElement.style.zIndex = String(this.currentMaxZIndex);
      
      // Remove focused class from all other dialogs
      this.activeDialogs.forEach(dialog => {
        if (dialog.id !== dialogId) {
          dialog.dialogElement?.classList.remove('fab-dialog--focused');
        }
      });
      
      // Add focused class to the current dialog
      dialogToFocus.dialogElement.classList.add('fab-dialog--focused');

      if (this._focusedDialogId !== dialogId) {
        this._focusedDialogId = dialogId;
        this._focusChangeListener?.(dialogId);
        this.dispatchDialogEvent(DIALOG_EVENTS.FOCUSED, dialogId);
      }
      this.updateVanillaTabs();
    }
  }

  private reassignFocusAfterDialogAction(affectedDialogId: string) {
    if (this._focusedDialogId === affectedDialogId) {
      let newFocusedId: string | null = null;
      // Try to find a non-minimized dialog to focus first
      for (const [id, dialog] of this.activeDialogs.entries()) {
        if (!dialog.isMinimized) {
          newFocusedId = id;
          break;
        }
      }

      if (newFocusedId) {
        this.bringToFront(newFocusedId);
      } else {
        this._focusedDialogId = null;
        this._focusChangeListener?.(null);
      }
    }
  }

  updateVanillaTabs() {
    if (this._vanillaDialogTabs) {
      this._vanillaDialogTabs.updateTabs(Array.from(this.activeDialogs.values()), this._focusedDialogId);
    }
  }

  onFocusChange(callback: (dialogId: string | null) => void) {
    this._focusChangeListener = callback;
  }

  get focusedDialogId(): string | null {
    return this._focusedDialogId;
  }
}

export const dialogManager = new DialogManager();