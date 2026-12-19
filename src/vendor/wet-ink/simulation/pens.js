import { gelPen, rollerball } from "./ball-pens.js";
import { embossingTool } from "./embossing-tool.js";
import { fountainPen } from "./fountain-pen.js";
import { highlighter } from "./highlighter.js";

export const PENS = {
  [fountainPen.id]: fountainPen,
  [rollerball.id]: rollerball,
  [gelPen.id]: gelPen,
  [highlighter.id]: highlighter,
  [embossingTool.id]: embossingTool,
};
