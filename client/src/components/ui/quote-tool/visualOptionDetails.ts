/** Original concept imagery, not photographs of a prior customer installation. */
export const visualOptionDetails:Record<string,Record<string,{image?:string;label?:string;description:string}>>={
  location:{
    standard:{image:"standard",description:"A regular wall, away from a fireplace."},
    fireplace:{image:"fireplace",description:"TV over the mantel or fireplace."},
  },
  mount:{
    customer:{description:"You already have a compatible TV mount."},
    fixed:{image:"fixed",description:"Stays flat and close to the wall."},
    tilting:{image:"tilting",description:"Angles the screen up or down."},
    fullMotion:{image:"full-motion",description:"Pulls out and swivels left or right."},
  },
  wires:{
    visible:{image:"visible-wires",description:"Cords are visible below the TV."},
    cover:{image:"cord-cover",label:"I already have a cord cover",description:"Customer supplies cover. Installation requires technician review."},
    "outlet-near":{image:"hidden-outlet",description:"Clean look; nearby outlet within 1–2 feet."},
    "outlet-far":{image:"hidden-outlet",description:"Clean look; existing outlet farther away."},
    "outlet-unknown":{image:"hidden-outlet",description:"Clean look; we check outlet distance."},
  },
  wall:{
    drywall:{description:"Smooth painted wall."},
    brick:{description:"Brick, stone or similar masonry."},
    highrise:{description:"Steel studs or high-rise construction."},
  },
};
