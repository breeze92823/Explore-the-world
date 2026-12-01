// Two optional Bloxity ways to dress a character, both of which must fall back to the game's own
// loader (avatar/loader.js) when they say no:
//  - the character kit (Legion.SDK.character.dress): Boxity builds the outfit from one outfit key;
//    only active when Boxity switches it on, otherwise dress() resolves null.
//  - custom characters (Legion.SDK.avatar.getCharacter): a whole replacement body that uses the same
//    bones as player.glb. No skin, body parts, proportions or accessories are applied to it.
// Nothing here throws.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import * as bloxity from '../bloxity.js'

// Handle { dispose(), say(text), ... } or null. proportions: 'game' because applyProportions() shapes the bones.
export async function dressWithKit(root, outfitKey) {
  if (!root || !outfitKey || !bloxity.kitEnabled()) return null
  return bloxity.dressCharacter({ THREE, GLTFLoader, root, outfitKey, proportions: 'game' })
}

const loader = new GLTFLoader()
const textures = new THREE.TextureLoader()

// `character` is { id, name, glbUrl, textureUrl, rig: { height, ... } } from the SDK, or null. Returns a Group
// shaped like loadBaseCharacter() (nodes, animations, scaled to game metres), or null to use the normal rig.
export async function loadCustomCharacter(character) {
  if (!character || typeof character.glbUrl !== 'string') return null
  try {
    const gltf = await loader.loadAsync(character.glbUrl)
    const root = cloneSkeleton(gltf.scene)
    root.name = 'character'
    let map = null
    if (typeof character.textureUrl === 'string' && character.textureUrl) {
      map = await textures.loadAsync(character.textureUrl)
      map.flipY = false
      map.colorSpace = THREE.SRGBColorSpace
    }
    root.traverse((o) => {
      if (!o.isMesh && !o.isSkinnedMesh) return
      o.castShadow = true
      o.frustumCulled = false
      if (map) o.material = new THREE.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0 })
    })
    root.animations = gltf.animations || []
    root.nodes = {}
    root.traverse((o) => {
      if (o.name) root.nodes[o.name] = o
    })
    const h = Number(character.rig?.height)
    root.scale.setScalar(PLAYER_DIMS.height / (Number.isFinite(h) && h > 0 ? h : RIG_HEIGHT))
    return root
  } catch (err) {
    console.warn('[kit] custom character failed to load; using the normal rig', err)
    return null
  }
}
