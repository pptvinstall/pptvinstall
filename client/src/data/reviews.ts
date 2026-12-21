/** Real Google reviews, word for word. Add only reviews that are on our Google page. */
export const customerReviews = [
  {
    quote:
      "Service was great and price was great. He was prompt and communication was perfect. He has did 3 prior installs and will be doing more in the near future.",
    name: "Sean Solomon",
    service: "Repeat customer",
  },
  {
    quote:
      "Justin walked me through all the TV mounting options he offered and explained each one. He mounted two TVs for me at a good price for the high quality work that was done.",
    name: "Josh B",
    service: "Multi-TV mount",
  },
  {
    quote:
      "Amazing!!! Justin did an amazing job and had great customer service! Completed the installation in a timely manner. Will definitely recommend to family/friends in the area!",
    name: "Khamari Whaley",
    service: "TV installation",
  },
] as const;

/** Sean has booked us more than once. */
export const repeatCustomerReview = customerReviews[0];
