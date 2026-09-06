export interface SampleUrl {
  name: string;
  url: string;
  source: string;
  description: string;
  format: string;
}

export const SAMPLE_URLS: SampleUrl[] = [
  {
    name: "Big Buck Bunny (Archive.org)",
    url: "https://archive.org/details/BigBuckBunny_328",
    source: "Archive.org Open Movie",
    description: "Classic open-source animated short film, reliable fast download",
    format: "720p HD",
  },
  {
    name: "Tears of Steel (Blender Open Movie)",
    url: "https://archive.org/details/Tears-of-Steel",
    source: "Archive.org Open Movie",
    description: "VFX open short film by Blender Foundation",
    format: "1080p Full HD",
  },
  {
    name: "Sintel (Blender Animation)",
    url: "https://archive.org/details/Sintel_741",
    source: "Archive.org Open Movie",
    description: "Fantasy animated open movie",
    format: "720p HD",
  },
  {
    name: "YouTube Sample - Me at the zoo",
    url: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    source: "YouTube",
    description: "The first video ever uploaded to YouTube (2005)",
    format: "480p",
  },
  {
    name: "YouTube Sample - Blender Studio Reel",
    url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    source: "YouTube",
    description: "Blender Open Projects Showreel",
    format: "1080p",
  },
];
