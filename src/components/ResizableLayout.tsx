import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';

interface ResizableLayoutProps {
  leftTitle?: string;
  leftHeaderExtra?: React.ReactNode;
  leftContent?: React.ReactNode;
  centerContent: React.ReactNode;
  rightTitle?: string;
  rightHeaderExtra?: React.ReactNode;
  rightContent?: React.ReactNode;
}

export const ResizableLayout: React.FC<ResizableLayoutProps> = ({
  leftTitle,
  leftHeaderExtra,
  leftContent,
  centerContent,
  rightTitle,
  rightHeaderExtra,
  rightContent,
}) => {
  const {
    leftPanelWidth,
    rightPanelWidth,
    leftPanelCollapsed,
    rightPanelCollapsed,
    setLeftPanelWidth,
    setRightPanelWidth,
    toggleLeftPanel,
    toggleRightPanel,
  } = useStudioStore();

  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | null>(null);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  const beginResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    setDraggingSide(side);
    startXRef.current = e.clientX;
    startWidthRef.current = side === 'left' ? leftPanelWidth : rightPanelWidth;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startXRef.current;
      if (side === 'left') {
        setLeftPanelWidth(startWidthRef.current + dx);
      } else {
        setRightPanelWidth(startWidthRef.current - dx);
      }
    };

    const onUp = () => {
      setDraggingSide(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="resizable-layout">
      {/* Left Resizable + Collapsible Panel */}
      {leftContent && !leftPanelCollapsed && (
        <>
          <aside className="resizable-side left" style={{ width: leftPanelWidth }}>
            <div className="panel-header">
              <span>{leftTitle}</span>
              <div className="panel-header-actions">
                {leftHeaderExtra}
                <button
                  className="btn icon-only"
                  title="Collapse panel"
                  onClick={toggleLeftPanel}
                >
                  <ChevronLeft size={14} />
                </button>
              </div>
            </div>
            <div className="panel-body">{leftContent}</div>
          </aside>
          <div
            className={`resize-handle ${draggingSide === 'left' ? 'dragging' : ''}`}
            title="Drag to resize • Double-click to reset"
            onPointerDown={(e) => beginResize('left', e)}
            onDoubleClick={() => setLeftPanelWidth(260)}
          />
        </>
      )}

      {/* Floating Expand Tab when Left Panel is collapsed */}
      {leftContent && leftPanelCollapsed && (
        <button
          className="collapse-tab left"
          title={`Expand ${leftTitle ?? 'Left Panel'}`}
          onClick={toggleLeftPanel}
        >
          <ChevronRight size={14} />
        </button>
      )}

      {/* Center Content */}
      <main className="resizable-center">{centerContent}</main>

      {/* Floating Expand Tab when Right Panel is collapsed */}
      {rightContent && rightPanelCollapsed && (
        <button
          className="collapse-tab right"
          title={`Expand ${rightTitle ?? 'Right Panel'}`}
          onClick={toggleRightPanel}
        >
          <ChevronLeft size={14} />
        </button>
      )}

      {/* Right Resizable + Collapsible Panel */}
      {rightContent && !rightPanelCollapsed && (
        <>
          <div
            className={`resize-handle ${draggingSide === 'right' ? 'dragging' : ''}`}
            title="Drag to resize • Double-click to reset"
            onPointerDown={(e) => beginResize('right', e)}
            onDoubleClick={() => setRightPanelWidth(300)}
          />
          <aside className="resizable-side right" style={{ width: rightPanelWidth }}>
            <div className="panel-header">
              <div className="panel-header-actions">
                <button
                  className="btn icon-only"
                  title="Collapse panel"
                  onClick={toggleRightPanel}
                >
                  <ChevronRight size={14} />
                </button>
                <span>{rightTitle}</span>
              </div>
              <div className="panel-header-actions">{rightHeaderExtra}</div>
            </div>
            <div className="panel-body">{rightContent}</div>
          </aside>
        </>
      )}
    </div>
  );
};
