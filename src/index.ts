// The package's API. The building blocks under it are in "postjet-render/core".
export { FileError, type FileOptions, type FileRef } from "./files";
export { renderSlides, type SlideImage } from "./slides";
export { SpecError, SlidesSpec, type SlidesInput, type VideoInput, VideoSpec } from "./spec";
export { renderVideo, type RenderedVideo, type VideoOptions } from "./video";
export { ComposeError, FfmpegMissingError, type VideoReport } from "./rendering/composer";
export { type CaptionCue, captionCues, type TimedWord } from "./domain/captions";
