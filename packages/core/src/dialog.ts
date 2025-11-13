import { dialogManager } from "./dialogManager";

export interface DialogOptions {
  title: string;
  content: string | HTMLElement;
  onClose?: (dialogId: string) => void;
  size?: 'small' | 'medium' | 'large' | 'full'; // Nouvelle option de taille
}

const MAXIMIZE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-maximize-icon lucide-maximize"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
const MINIMIZE_ICON_SVG_FOR_EXPAND = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-minimize-icon lucide-minimize"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>`;


export class Dialog {
  public readonly id: string;
  public dialogElement: HTMLElement | null = null;
  public options: DialogOptions;
  public isMinimized: boolean = false;
  public isExpanded: boolean = false;
  public _previousPosition: { left: string; top: string; width: string; height: string; } | null = null; // Stores state before expansion
  public _preMinimizePosition: { left: string; top: string; width: string; height: string; } | null = null; // Stores state before minimization
  public _wasExpandedBeforeMinimize: boolean = false; // Flag to remember if it was expanded before minimizing

  // Références aux éléments des boutons de contrôle
  public minimizeButtonElement: HTMLElement | null = null;
  public expandButtonElement: HTMLElement | null = null;
  public closeButtonElement: HTMLElement | null = null;

  private isDragging = false;
  private isResizing = false;
  private offsetX = 0;
  private offsetY = 0;
  private initialWidth = 0;
  private initialHeight = 0;
  private initialMouseX = 0;
  private initialMouseY = 0;

  constructor(options: DialogOptions) {
    this.options = { ...options, size: options.size || 'medium' }; // 'medium' par défaut
    this.id = `fab-dialog-${Math.random().toString(36).substr(2, 9)}`;
  }

  private _calculateDimensions(size: DialogOptions['size']): { width: number; height: number } {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let width: number;
    let height: number;

    switch (size) {
      case 'small':
        width = Math.max(viewportWidth * 0.3, 300); // 30% de la largeur, min 300px
        height = Math.max(viewportHeight * 0.4, 200); // 40% de la hauteur, min 200px
        break;
      case 'large':
        width = Math.max(viewportWidth * 0.7, 600); // 70% de la largeur, min 600px
        height = Math.max(viewportHeight * 0.8, 400); // 80% de la hauteur, min 400px
        break;
      case 'full':
        width = viewportWidth; // 100% de la largeur
        height = viewportHeight; // 100% de la hauteur
        break;
      case 'medium':
      default:
        width = Math.max(viewportWidth * 0.5, 400); // 50% de la largeur, min 400px
        height = Math.max(viewportHeight * 0.6, 300); // 60% de la hauteur, min 300px
        break;
    }

    // Ensure dialog does not exceed viewport dimensions
    width = Math.min(width, viewportWidth);
    height = Math.min(height, viewportHeight);

    return { width, height };
  }

  private createDialogElement(): HTMLElement {
    const dialog = document.createElement("div");
    dialog.id = this.id;
    dialog.className = "fab-dialog";
    dialog.style.zIndex = "1000";
    dialog.setAttribute("role", "dialog"); // Ajout pour l'accessibilité
    dialog.setAttribute("aria-labelledby", `${this.id}-title`); // Ajout pour l'accessibilité
    dialog.setAttribute("tabindex", "-1"); // Permet de focaliser la boîte de dialogue

    dialog.addEventListener("mousedown", (_e) => {
      if (!this.isDragging && !this.isResizing) {
        dialogManager.bringToFront(this.id);
      }
    });

    const header = document.createElement("div");
    header.className = "fab-dialog-header";
    
    const titleElement = document.createElement("h3");
    titleElement.className = "fab-dialog-title";
    titleElement.id = `${this.id}-title`; // Ajout d'un ID pour aria-labelledby
    titleElement.textContent = this.options.title;
    header.appendChild(titleElement);

    const controls = document.createElement("div");
    controls.className = "fab-dialog-controls";

    // Minimize Button
    this.minimizeButtonElement = document.createElement("button");
    this.minimizeButtonElement.className = "fab-dialog-control-button fab-dialog-minimize-button";
    this.minimizeButtonElement.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-minus"><path d="M5 12h14"/></svg>`;
    this.minimizeButtonElement.setAttribute("aria-label", "Minimiser la boîte de dialogue"); // Ajout pour l'accessibilité
    this.minimizeButtonElement.onclick = (e) => {
      e.stopPropagation();
      this.minimize();
    };
    controls.appendChild(this.minimizeButtonElement);

    // Expand/Restore Button
    this.expandButtonElement = document.createElement("button");
    this.expandButtonElement.className = "fab-dialog-control-button fab-dialog-expand-button";
    this.expandButtonElement.innerHTML = MAXIMIZE_ICON_SVG; // Initial icon is maximize
    this.expandButtonElement.setAttribute("aria-label", "Agrandir la boîte de dialogue"); // Ajout pour l'accessibilité
    this.expandButtonElement.setAttribute("aria-expanded", "false"); // Ajout pour l'accessibilité
    this.expandButtonElement.onclick = (e) => {
      e.stopPropagation();
      this.toggleExpand();
    };
    controls.appendChild(this.expandButtonElement);

    // Close Button
    this.closeButtonElement = document.createElement("button");
    this.closeButtonElement.className = "fab-dialog-control-button fab-dialog-close-button";
    this.closeButtonElement.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
    this.closeButtonElement.setAttribute("aria-label", `Fermer la boîte de dialogue ${this.options.title}`); // Ajout pour l'accessibilité
    this.closeButtonElement.onclick = (e) => {
      e.stopPropagation();
      this.close();
    };
    controls.appendChild(this.closeButtonElement);

    header.appendChild(controls);

    const contentWrapper = document.createElement("div");
    contentWrapper.className = "fab-dialog-content";
    if (typeof this.options.content === "string") {
      contentWrapper.innerHTML = this.options.content;
    } else {
      contentWrapper.appendChild(this.options.content);
    }

    const resizeHandle = document.createElement("div");
    resizeHandle.className = "fab-dialog-resize-handle";
    resizeHandle.setAttribute("aria-label", "Redimensionner la boîte de dialogue"); // Ajout pour l'accessibilité

    dialog.appendChild(header);
    dialog.appendChild(contentWrapper);
    dialog.appendChild(resizeHandle);

    this.setupDrag(header, dialog);
    this.setupResize(resizeHandle, dialog);

    return dialog;
  }

  private setupDrag(handle: HTMLElement, element: HTMLElement) {
    let initialTouchX: number;
    let initialTouchY: number;
    const DRAG_THRESHOLD = 5; // Pixels to move before considering it a drag

    const startDrag = (clientX: number, clientY: number) => {
      if (this.isResizing || this.isExpanded) return;
      this.isDragging = true;
      this.offsetX = clientX - element.getBoundingClientRect().left;
      this.offsetY = clientY - element.getBoundingClientRect().top;
      handle.style.cursor = "grabbing";
      document.body.classList.add('no-select');
      element.style.transition = "none";
      dialogManager.bringToFront(this.id);
    };

    const doDrag = (clientX: number, clientY: number) => {
      if (!this.isDragging) return;

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const dialogRect = element.getBoundingClientRect();

      let newLeft = clientX - this.offsetX;
      let newTop = clientY - this.offsetY;

      newLeft = Math.max(0, newLeft);
      newLeft = Math.min(newLeft, viewportWidth - dialogRect.width);

      newTop = Math.max(0, newTop);
      newTop = Math.min(newTop, viewportHeight - dialogRect.height);

      element.style.left = `${newLeft}px`;
      element.style.top = `${newTop}px`;
    };

    const endDrag = () => {
      this.isDragging = false;
      handle.style.cursor = "grab";
      document.body.classList.remove('no-select');
      element.style.transition = "";
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      startDrag(e.clientX, e.clientY);
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      doDrag(e.clientX, e.clientY);
    };

    const onMouseUp = () => {
      endDrag();
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        // Do NOT call e.preventDefault() or e.stopPropagation() here immediately
        initialTouchX = e.touches[0].clientX;
        initialTouchY = e.touches[0].clientY;
        document.addEventListener("touchmove", onTouchMove, { passive: false });
        document.addEventListener("touchend", onTouchEnd);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        const currentTouchX = e.touches[0].clientX;
        const currentTouchY = e.touches[0].clientY;
        const deltaX = Math.abs(currentTouchX - initialTouchX);
        const deltaY = Math.abs(currentTouchY - initialTouchY);

        if (!this.isDragging && (deltaX > DRAG_THRESHOLD || deltaY > DRAG_THRESHOLD)) {
          // Only start drag and prevent default if threshold is met
          startDrag(initialTouchX, initialTouchY);
          e.preventDefault(); // Prevent scrolling
          e.stopPropagation(); // Prevent event from bubbling up
        } else if (this.isDragging) {
          e.preventDefault(); // Continue preventing scrolling
          e.stopPropagation(); // Continue preventing event from bubbling up
          doDrag(currentTouchX, currentTouchY);
        }
      }
    };

    const onTouchEnd = () => {
      endDrag();
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
    };

    handle.addEventListener("mousedown", onMouseDown);
    handle.addEventListener("touchstart", onTouchStart, { passive: false });
  }

  private setupResize(handle: HTMLElement, element: HTMLElement) {
    let initialTouchX: number;
    let initialTouchY: number;
    const RESIZE_THRESHOLD = 5; // Pixels to move before considering it a resize

    const startResize = (clientX: number, clientY: number) => {
      if (this.isDragging || this.isExpanded) return; // Disable resize if expanded
      this.isResizing = true;
      this.initialWidth = element.offsetWidth;
      this.initialHeight = element.offsetHeight;
      this.initialMouseX = clientX;
      this.initialMouseY = clientY;
      element.style.transition = "none";
      document.body.classList.add('no-select');
      dialogManager.bringToFront(this.id);
    };

    const doResize = (clientX: number, clientY: number) => {
      if (!this.isResizing) return;
      const dx = clientX - this.initialMouseX;
      const dy = clientY - this.initialMouseY;

      const newWidth = Math.max(this.initialWidth + dx, 300); // Minimum width
      const newHeight = Math.max(this.initialHeight + dy, 200); // Minimum height

      element.style.width = `${Math.min(newWidth, window.innerWidth)}px`;
      element.style.height = `${Math.min(newHeight, window.innerHeight)}px`;
    };

    const endResize = () => {
      this.isResizing = false;
      element.style.transition = "";
      document.body.classList.remove('no-select');
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      startResize(e.clientX, e.clientY);
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    };

    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      doResize(e.clientX, e.clientY);
    };

    const onMouseUp = () => {
      endResize();
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        // Do NOT call e.preventDefault() or e.stopPropagation() here immediately
        initialTouchX = e.touches[0].clientX;
        initialTouchY = e.touches[0].clientY;
        document.addEventListener("touchmove", onTouchMove, { passive: false });
        document.addEventListener("touchend", onTouchEnd);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        const currentTouchX = e.touches[0].clientX;
        const currentTouchY = e.touches[0].clientY;
        const deltaX = Math.abs(currentTouchX - initialTouchX);
        const deltaY = Math.abs(currentTouchY - initialTouchY);

        if (!this.isResizing && (deltaX > RESIZE_THRESHOLD || deltaY > RESIZE_THRESHOLD)) {
          // Only start resize and prevent default if threshold is met
          startResize(initialTouchX, initialTouchY);
          e.preventDefault(); // Prevent scrolling
          e.stopPropagation(); // Prevent event from bubbling up
        } else if (this.isResizing) {
          e.preventDefault(); // Continue preventing scrolling
          e.stopPropagation(); // Continue preventing event from bubbling up
          doResize(currentTouchX, currentTouchY);
        }
      }
    };

    const onTouchEnd = () => {
      endResize();
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
    };

    handle.addEventListener("mousedown", onMouseDown);
    handle.addEventListener("touchstart", onTouchStart, { passive: false });
  }

  public render() {
    this.dialogElement = this.createDialogElement();
    document.body.appendChild(this.dialogElement);
    dialogManager.registerDialog(this);

    if (this.dialogElement) {
      const { width, height } = this._calculateDimensions(this.options.size);
      this.dialogElement.style.width = `${width}px`;
      this.dialogElement.style.height = `${height}px`;

      let initialLeft = (window.innerWidth - width) / 2;
      let initialTop = (window.innerHeight - height) / 2;

      this.dialogElement.style.left = `${initialLeft}px`;
      this.dialogElement.style.top = `${initialTop}px`;
      this.dialogElement.style.transform = "none";

      if (this.options.size === 'full') {
        this.isExpanded = true;
        this.dialogElement.classList.add('fab-dialog--expanded');
        this.setExpandIcon(true);
        // Pour la taille 'full', _previousPosition doit être un état non agrandi par défaut
        const { width: mediumWidth, height: mediumHeight } = this._calculateDimensions('medium');
        const mediumLeft = (window.innerWidth - mediumWidth) / 2;
        const mediumTop = (window.innerHeight - mediumHeight) / 2;
        this._previousPosition = {
          left: `${mediumLeft}px`,
          top: `${mediumTop}px`,
          width: `${mediumWidth}px`,
          height: `${mediumHeight}px`,
        };
      } else {
        this.isExpanded = false;
        this.dialogElement.classList.remove('fab-dialog--expanded');
        this.setExpandIcon(false);
        this._previousPosition = {
          left: this.dialogElement.style.left,
          top: this.dialogElement.style.top,
          width: this.dialogElement.style.width,
          height: this.dialogElement.style.height,
        };
      }
    }
  }

  public toggleExpand() {
    dialogManager.toggleDialogExpand(this.id);
  }

  public minimize() {
    dialogManager.minimizeDialog(this.id);
  }

  public restore() {
    dialogManager.restoreDialog(this.id);
  }

  public close() {
    if (this.dialogElement && document.body.contains(this.dialogElement)) {
      document.body.removeChild(this.dialogElement);
    }
    this.dialogElement = null; // Ensure dialogElement is nullified
    dialogManager.unregisterDialog(this.id);
    this.options.onClose?.(this.id);
  }

  // Méthodes pour mettre à jour l'icône d'expansion/contraction
  public setExpandIcon(isExpanded: boolean) {
    if (this.expandButtonElement) {
      this.expandButtonElement.innerHTML = isExpanded ? MINIMIZE_ICON_SVG_FOR_EXPAND : MAXIMIZE_ICON_SVG;
      this.expandButtonElement.setAttribute("aria-label", isExpanded ? "Restaurer la boîte de dialogue" : "Agrandir la boîte de dialogue");
      this.expandButtonElement.setAttribute("aria-expanded", String(isExpanded));
    }
  }
}