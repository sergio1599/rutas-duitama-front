import { useEffect, useRef, useState } from 'react'
import type { Planner } from './usePlanner'
import { PlaceInput } from './PlaceInput'
import styles from './Planner.module.css'
export function JourneyForm({planner}:{planner:Planner}) {
 const [locationMessage,setLocationMessage] = useState(''), locationGeneration = useRef(0)
 useEffect(() => { locationGeneration.current++; return () => { locationGeneration.current++ } }, [planner.state.origin.text, planner.state.origin.chosen])
 const locate = () => {
  const generation = ++locationGeneration.current
  if (!navigator.geolocation) {setLocationMessage('Ubicación no disponible.');return}
  setLocationMessage('Solicitando ubicación…')
  navigator.geolocation.getCurrentPosition(position=>{
   if (generation !== locationGeneration.current) return
   planner.choose('origin',{id:'current-location',label:'Mi ubicación',point:{lat:position.coords.latitude,lon:position.coords.longitude}});setLocationMessage('Ubicación elegida como origen.')
  },()=>{if(generation===locationGeneration.current)setLocationMessage('No se pudo obtener tu ubicación.')},{timeout:10000,maximumAge:0})
 }
 return <section className={styles.planner} aria-labelledby="planner-title" onChange={()=>{locationGeneration.current++}}>
  <h2 id="planner-title">Planear viaje directo</h2>
  <p>Elige y confirma ambos lugares. Se busca una sola buseta, sin transbordos.</p>
  <p role="note" aria-label="Procesamiento externo">Al enviar una búsqueda, el texto de búsqueda y los puntos necesarios se envían a servicios externos de búsqueda de lugares y cálculo de caminatas.</p>
  <PlaceInput planner={planner} endpoint="origin" />
  <button type="button" onClick={()=>{locationGeneration.current++;planner.swap()}}>Intercambiar origen y destino</button>
  <PlaceInput planner={planner} endpoint="destination" />
  <label htmlFor="max-walk">Caminata máxima por extremo</label>
  <select id="max-walk" value={planner.state.maxWalk} onChange={e=>planner.setMaxWalk(Number(e.target.value) as 300|500|800)}>{[300,500,800].map(n=><option key={n} value={n}>{n} m</option>)}</select>
  <button type="button" onClick={locate}>Usar mi ubicación como origen</button><p role="status">{locationMessage}</p>
  <button type="button" disabled={!planner.state.origin.chosen || !planner.state.destination.chosen || planner.state.status==='loading'} onClick={()=>void planner.plan()}>Buscar viaje directo</button>
  {planner.state.status==='loading' && <button type="button" onClick={planner.cancel}>Cancelar búsqueda</button>}
 </section>
}
