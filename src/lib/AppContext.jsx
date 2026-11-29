import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

const AppCtx = createContext({ appContext: {}, setAppContext: () => {} });

export function AppContextProvider({ children }) {
  const [appContext, setAppContextRaw] = useState({});
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantTool, setAssistantTool] = useState(null);
  const assistantTargetRef = useRef(null);
  const registerAssistantTool = useCallback((target) => {
    assistantTargetRef.current = target;
    setAssistantTool(target.snapshot);
    return () => {
      if (assistantTargetRef.current === target) {
        assistantTargetRef.current = null;
        setAssistantTool(null);
      }
    };
  }, []);
  const applyAssistantText = useCallback(({ instance, field, text, mode, expectedValue }) => {
    const target = assistantTargetRef.current;
    if (!target || target.snapshot.instance !== instance || target.snapshot.field !== field || target.snapshot.busy || target.snapshot.value !== expectedValue) return false;
    if (!['append', 'replace'].includes(mode) || typeof text !== 'string' || !text.trim() || text.length > 20000) return false;
    target.apply(text.trim(), mode);
    return true;
  }, []);
  const openAssistant = useCallback(() => setAssistantOpen(true), []);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);

  // Merges new fields into existing context (no need to spread in callers)
  const setAppContext = useCallback((data) => {
    if (typeof data === 'function') {
      setAppContextRaw(data);
    } else {
      setAppContextRaw(prev => ({ ...prev, ...data }));
    }
  }, []);

  return (
    <AppCtx.Provider value={{ appContext, setAppContext, assistantOpen, openAssistant, closeAssistant, assistantTool, registerAssistantTool, applyAssistantText }}>
      {children}
    </AppCtx.Provider>
  );
}

export const useAppContext = () => useContext(AppCtx);
// An explicit, mounted editor registers only its own text field and safe metadata.
export function useAssistantTool({ active, snapshot, apply }) {
  const { registerAssistantTool } = useAppContext();
  const instance = useRef(null);
  if (!instance.current) instance.current = crypto.randomUUID();
  const serialized = JSON.stringify(snapshot);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (!active || !registerAssistantTool) return;
    return registerAssistantTool({ snapshot: { ...JSON.parse(serialized), instance: instance.current }, apply: (text, mode) => applyRef.current(text, mode) });
  }, [active, serialized, registerAssistantTool]);
}
