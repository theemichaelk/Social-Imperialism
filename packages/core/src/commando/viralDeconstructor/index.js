'use strict';

/**
 * Viral Format Deconstructor & Replicator barrel.
 */
const viralDeconstructor = {
  sourceIngest: require('./sourceIngest'),
  formatStudy: require('./formatStudy'),
  layerDecomposer: require('./layerDecomposer'),
  captionBlueprint: require('./captionBlueprint'),
  kitBuilder: require('./kitBuilder'),
  variationGenerator: require('./variationGenerator'),
  driveKitExporter: require('./driveKitExporter'),
  deconstructorStore: require('./deconstructorStore'),
  deconstructorEvents: require('./deconstructorEvents'),
  pipeline: require('./pipeline'),
  handlers: require('./handlers'),
  templateLibrary: require('./templateLibrary'),
  redditPersonalBrandPipeline: require('./redditPersonalBrandPipeline'),
  registerViralDeconstructorHandlers: require('./handlers').registerViralDeconstructorHandlers,
  VIRAL_DECONSTRUCTOR_CHANNELS: require('./handlers').VIRAL_DECONSTRUCTOR_CHANNELS,
};

module.exports = viralDeconstructor;
