/* ================= Export: what the Unity importer learns of a road besides its line ================= */
const ROAD_DETAILS_VERSION = 1;

/**
 * The fields that a person has set, for an entry of `roads` in world.json.
 * @param {RoadRecord} road of the package: its line and the places where it meets others are cut already
 * @param {(x: number, y: number) => object} toPoint a place in cells → a point of world.json
 */
function roadDetails({surface, lanes, shoulder, isMarked, travel, joins}, toPoint) {
  const metres = ({x_m, z_m}) => ({x_m, z_m});
  return {
    ...(surface && {surface}),
    ...{lanes: lanes || 1, shoulder_m: shoulder || 0, marked: !!isMarked},
    ...(travel?.length && {travel}),
    ...(joins?.length && {joins: joins.map((place) => metres(toPoint(...place)))}),
  };
}
