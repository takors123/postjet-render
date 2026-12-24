// The building blocks: lay text out without drawing it, draw one layer, put a
// board together, or compose a video from buffers. These may change between
// minor versions; the main entry doesn't.
export * from "./types";
export { answerBox, questionBox, revealFrame } from "./domain/ama";
export { BOARD_CANVAS, type BoardFrame, type BoardRect, placeBox, svgOpen, svgRect } from "./domain/board";
export { bandBottom, captionBox, fadeArea } from "./domain/fade-in";
export { keyColour, keySimilarity } from "./domain/green-screen";
export { energyStartMs } from "./domain/track-start";
export { CAPTION_LOOK, CAPTION_TOPS, captionTrack, renderCaptionSheet } from "./rendering/captions";
export { CANVAS, SAFE_AREAS, textArea } from "./rendering/canvas";
export { compose, type ComposeInput, composeArgs, composePlan } from "./rendering/composer";
export { type BoxBounds, boxBounds, checkFit, type FitCheck, layoutSlide, type SlideLayoutResult } from "./rendering/layout";
export { measureText } from "./rendering/measure";
export { type BoardPicture, boardImage, framedImage, renderBoardFrame, renderSlide, renderTextLayer, type SlideBackground, type SlideInput, type SlideSticker } from "./rendering/render";
export { FONTS } from "./rendering/font-registry";
export { type RenderTheme, STYLES } from "./rendering/styles";
