'use strict';

// Keep the result order and existing data, look up each missing cover once.
// An unavailable poster never blocks the other titles.
async function enrichMovieCovers(movies, lookup, allDetails=false, maxLookups=10) {
  const pending=new Map();
  return Promise.all(movies.map(async movie=>{
    if(!allDetails&&movie.poster)return movie;
    if(!pending.has(movie.id)){if(pending.size>=maxLookups)return movie;pending.set(movie.id,Promise.resolve().then(()=>lookup(movie.id)).catch(()=>null));}
    const details=await pending.get(movie.id);
    if(!details)return movie;
    return allDetails?{...movie,...details,title:movie.title,year:movie.year||details.year,type:movie.type,poster:details.poster||movie.poster||null}:{...movie,poster:details.poster||movie.poster||null};
  }));
}
module.exports={enrichMovieCovers};
