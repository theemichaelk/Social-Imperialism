'use strict';

/**
 * Unified Social Imperialism Chief of Staff Cortex — Singleton Wiring & Exports.
 */
const types = require('./types');
const security = require('./security');
const persistence = require('./persistence');
const { ContextGraph } = require('./contextGraph');
const { TaskGraphStore } = require('./taskGraphStore');
const wisdomCore = require('./wisdomCore');
const { ChiefOfStaffOrchestrator, decomposeDirective, formatCommandResponse } = require('./orchestrator');
const { LiveSupportOperator } = require('./liveSupportOperator');
const { QuantumBus, isQuantumBusEnvelope, sseClientMayReceive } = require('./quantumBus');
const { SIDEBAR_MODULES, MODULE_ALIASES, ModuleAdapters } = require('./moduleAdapters');
const { PLAYBOOK_SPECS, WorkflowTriggerEngine } = require('./workflowTriggers');
const { BUILTIN_ROUTINES, RoutinesEngine } = require('./routinesEngine');
const { WisdomLoop } = require('./wisdomLoop');
const { KnowledgeIndex } = require('./knowledgeIndex');

function createChiefOfStaffCortex(options = {}) {
  const baseDir = options.baseDir || persistence.DEFAULT_BASE_DIR;
  const knowledgeIndex = new KnowledgeIndex({ repoRoot: options.repoRoot });
  const contextGraph = new ContextGraph({ baseDir, knowledgeIndex });
  const taskGraphStore = new TaskGraphStore({ baseDir });
  const quantumBus = new QuantumBus({ contextGraph, sseBroadcaster: options.sseBroadcaster });
  const moduleAdapters = new ModuleAdapters({ bus: quantumBus, contextGraph });
  const liveSupportOperator = new LiveSupportOperator({ contextGraph, bus: quantumBus });
  const wisdomLoop = new WisdomLoop({ baseDir, contextGraph });
  const orchestrator = new ChiefOfStaffOrchestrator({
    contextGraph,
    taskGraphStore,
    bus: quantumBus,
    moduleAdapters,
    liveSupportOperator,
    wisdomLoop,
    nodeExecutor: options.nodeExecutor,
  });
  const workflowTriggers = new WorkflowTriggerEngine({
    bus: quantumBus,
    contextGraph,
    liveSupportOperator,
    orchestrator,
    wisdomLoop,
  });
  workflowTriggers.attach();

  const routinesEngine = new RoutinesEngine({
    baseDir,
    orchestrator,
    contextGraph,
    bus: quantumBus,
  });

  return {
    types,
    security,
    persistence,
    wisdomCore,
    contextGraph,
    taskGraphStore,
    quantumBus,
    moduleAdapters,
    liveSupportOperator,
    orchestrator,
    workflowTriggers,
    routinesEngine,
    wisdomLoop,
    knowledgeIndex,
  };
}

const defaultCortex = createChiefOfStaffCortex();

module.exports = {
  createChiefOfStaffCortex,
  defaultCortex,
  types,
  security,
  persistence,
  wisdomCore,
  ContextGraph,
  TaskGraphStore,
  ChiefOfStaffOrchestrator,
  decomposeDirective,
  formatCommandResponse,
  LiveSupportOperator,
  QuantumBus,
  isQuantumBusEnvelope,
  sseClientMayReceive,
  SIDEBAR_MODULES,
  MODULE_ALIASES,
  ModuleAdapters,
  PLAYBOOK_SPECS,
  WorkflowTriggerEngine,
  BUILTIN_ROUTINES,
  RoutinesEngine,
  WisdomLoop,
  KnowledgeIndex,
};
