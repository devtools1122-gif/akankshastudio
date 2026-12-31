export type StudioMediaItem = {
  id: string;
  title: string;
  category: "WEDDING" | "PRE_WEDDING" | "CANDID" | "CINEMATOGRAPHY" | "EVENT";
  image: string;
  mediaType: "IMAGE";
};

const photos = [
  ["01-jpg", "The beginning of forever", "WEDDING"],
  ["01-jpg-1", "A promise in portrait", "PRE_WEDDING"],
  ["01-jpg-2", "The joy between moments", "CANDID"],
  ["01-jpg-3", "An heirloom kind of portrait", "WEDDING"],
  ["02-jpg", "Together, in every frame", "WEDDING"],
  ["02-jpg-1", "The light before the vows", "PRE_WEDDING"],
  ["02-jpg-2", "A celebration remembered", "EVENT"],
  ["02-jpg-3", "The details that mattered", "CANDID"],
  ["03-jpg", "A quiet kind of forever", "WEDDING"],
  ["03-jpg-1", "The warmth of the day", "CANDID"],
  ["03-jpg-2", "Before the celebration", "PRE_WEDDING"],
  ["03-jpg-3", "In the middle of the story", "EVENT"],
  ["04-jpg", "A moment held gently", "CANDID"],
  ["04-jpg-1", "The family around you", "EVENT"],
  ["04-jpg-2", "A little closer", "PRE_WEDDING"],
  ["05-jpg", "When everything fell into place", "WEDDING"],
  ["05-jpg-1", "The day unfolding", "EVENT"],
  ["05-jpg-2", "Every glance, remembered", "CANDID"],
  ["06-jpg", "Where the light found us", "WEDDING"],
  ["design-01-jpg", "Designed to be remembered", "EVENT"],
  ["design-02-jpg", "The celebration in full colour", "EVENT"],
  ["design-03-jpg", "Made of small moments", "CANDID"],
  ["design-04-jpg", "A frame for every feeling", "EVENT"],
  ["design-05-jpg", "The room, alive", "EVENT"],
  ["design-06-jpg", "A portrait of together", "PRE_WEDDING"],
  ["design-07-jpg", "An evening in bloom", "EVENT"],
  ["design-08-jpg", "The art of noticing", "CANDID"],
  ["design-09-jpg", "Every chapter, kept", "WEDDING"],
  ["design-10-jpg", "The in-between moments", "CANDID"],
  ["design-11-jpg", "The day as it was", "WEDDING"],
  ["design-12-jpg", "The final look", "PRE_WEDDING"],
] as const;

export const studioPhotos: StudioMediaItem[] = photos.map(([id, title, category]) => ({
  id,
  title,
  category,
  image: `/media/${id}.webp`,
  mediaType: "IMAGE",
}));

export const studioVideos = [
  {
    id: "studio-teaser-1",
    title: "Akanksha Studio wedding film",
    category: "CINEMATOGRAPHY",
    image: "/media/design-12-jpg.webp",
    mediaType: "VIDEO",
    s3Url: "/media/teaser-1.mp4",
  },
  {
    id: "studio-teaser-2",
    title: "The celebration in motion",
    category: "CINEMATOGRAPHY",
    image: "/media/design-11-jpg.webp",
    mediaType: "VIDEO",
    s3Url: "/media/teaser-02.mp4",
  },
  {
    id: "studio-film-0604",
    title: "Every moment, beautifully told",
    category: "CINEMATOGRAPHY",
    image: "/media/design-09-jpg.webp",
    mediaType: "VIDEO",
    s3Url: "/media/0604.mp4",
  },
] as const;
